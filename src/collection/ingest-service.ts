import fs from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import type {
  ForkRelation,
  ForkResolutionInput,
  ModelRequestRecord,
  NormalizedRecord,
  SessionBuildInput,
  SessionModel,
} from '@/core/domain/types';
import type { ProviderAdapter, SourceFile } from '@/providers/types';
import { withTransaction } from '@/persistence/db';
import {
  findSessionsSharingMessages,
  loadForkResolutionInput,
  loadSessionBuildInput,
  sessionProvider,
} from '@/persistence/build-input-repo';
import { rowToAgentRun } from '@/persistence/mappers';
import { writeDerivedSession } from '@/persistence/derived-repo';
import { clearImportErrors, recordImportError } from '@/persistence/import-errors-repo';
import { clearSourceRecords, createRecordWriter, type RecordWriter } from '@/persistence/records-repo';
import {
  getSourceFile,
  listSourceFiles,
  newSourceFileState,
  setLastError,
  setMissingOnDisk,
  upsertSourceFile,
  type SourceFileState,
} from '@/persistence/source-files-repo';
import { decideRead } from './file-cursor';
import { readLineBatches } from './jsonl-reader';

/** The slice of the core public API the pipeline uses; injected so tests can fake core. */
export interface CoreApi {
  buildSession(input: SessionBuildInput): SessionModel;
  resolveForks(inputs: ForkResolutionInput[]): ForkRelation[];
  mergeModelRequest(existing: ModelRequestRecord, incoming: ModelRequestRecord): ModelRequestRecord;
}

export interface IngestDeps {
  db: DatabaseSync;
  adapters: ProviderAdapter[];
  core: CoreApi;
  now?: () => Date;
  /** Lines per transaction. Default 2000. */
  batchSize?: number;
  /** Read chunk size in bytes. Default 1 MiB. */
  chunkSize?: number;
}

export interface IngestSummary {
  filesScanned: number;
  filesIngested: number;
  filesSkipped: number;
  filesMissing: number;
  linesProcessed: number;
  /** Import errors recorded during this run. */
  importErrors: number;
  sessionsRebuilt: number;
  errors: string[];
  elapsedMs: number;
}

export interface IngestService {
  ingestAll(): Promise<IngestSummary>;
  ingestPaths(paths: string[]): Promise<IngestSummary>;
}

const META_SUFFIX = '.meta.json';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ENOENT';
}

export function createIngestService(deps: IngestDeps): IngestService {
  const { db, adapters, core } = deps;
  const now = deps.now ?? (() => new Date());
  const batchSize = deps.batchSize ?? 2000;
  const writer: RecordWriter = createRecordWriter(db, core.mergeModelRequest);

  interface RunState {
    summary: IngestSummary;
    affectedSessions: Set<string>;
  }

  function newRun(): RunState {
    return {
      summary: {
        filesScanned: 0,
        filesIngested: 0,
        filesSkipped: 0,
        filesMissing: 0,
        linesProcessed: 0,
        importErrors: 0,
        sessionsRebuilt: 0,
        errors: [],
        elapsedMs: 0,
      },
      affectedSessions: new Set(),
    };
  }

  function markPending(records: NormalizedRecord[]): void {
    const insert = db.prepare('INSERT OR IGNORE INTO pending_session_builds (session_id) VALUES (?)');
    for (const id of new Set(records.map((r) => r.sessionId))) insert.run(id);
  }

  function touch(run: RunState, records: NormalizedRecord[]): void {
    for (const record of records) run.affectedSessions.add(record.sessionId);
  }

  async function ingestSidecar(adapter: ProviderAdapter, source: SourceFile, run: RunState): Promise<void> {
    const records = (await adapter.readSidecar(source)).filter((record) => {
      if (record.kind !== 'agent_run') return true;
      const row = db.prepare('SELECT * FROM agent_runs WHERE session_id = ? AND agent_id = ?').get(record.sessionId, record.agentId);
      if (!row) return true;
      const stored = rowToAgentRun(row);
      return Object.entries(record).some(([key, value]) => value !== null && value !== stored[key as keyof typeof stored]);
    });
    if (records.length === 0) return;
    withTransaction(db, () => {
      writer.write(records);
      markPending(records);
    });
    touch(run, records);
  }

  async function ingestFile(adapter: ProviderAdapter, source: SourceFile, run: RunState): Promise<void> {
    run.summary.filesScanned += 1;
    let stat: Awaited<ReturnType<typeof fs.stat>>;
    try {
      stat = await fs.stat(source.absolutePath);
    } catch (error) {
      if (!isNotFound(error)) throw error;
      const known = getSourceFile(db, source.fileKey);
      if (known && !known.missingOnDisk) setMissingOnDisk(db, source.fileKey, true);
      if (known) run.summary.filesMissing += 1;
      return;
    }

    const previous = getSourceFile(db, source.fileKey);
    const fileStat = { inode: Number(stat.ino), sizeBytes: Number(stat.size), mtimeMs: Math.floor(Number(stat.mtimeMs)) };
    const decision = decideRead(previous, fileStat, adapter.parserVersion);

    if (decision.action === 'skip') {
      run.summary.filesSkipped += 1;
      if (previous?.missingOnDisk) setMissingOnDisk(db, source.fileKey, false);
      if (source.role === 'subagent') await ingestSidecar(adapter, source, run);
      return;
    }

    if (source.role === 'subagent') await ingestSidecar(adapter, source, run);

    const base: SourceFileState = previous ?? newSourceFileState(source, adapter.parserVersion);
    const identity = {
      ...base,
      provider: source.provider,
      absolutePath: source.absolutePath,
      sessionId: source.sessionId,
      role: source.role,
      agentId: source.agentId,
      inode: fileStat.inode,
      birthtimeMs: Math.floor(Number(stat.birthtimeMs)),
      parserVersion: adapter.parserVersion,
      missingOnDisk: false,
      lastScannedAt: now().toISOString(),
      lastError: null,
    };

    const fromOffset = decision.fromOffset;
    let offset = fromOffset;
    let lineCount = fromOffset === 0 ? 0 : (previous?.lineCount ?? 0);
    let sizeBytes = fromOffset === 0 ? 0 : (previous?.sizeBytes ?? 0);
    let mtimeMs = fromOffset === 0 ? 0 : (previous?.mtimeMs ?? 0);

    const replacing = fromOffset === 0 && previous !== null;
    const replacement: Array<{ records: NormalizedRecord[]; failures: Array<{ line: number; reason: string }>; count: number }> = [];

    for await (const lines of readLineBatches(source.absolutePath, fromOffset, {
      startLineNumber: lineCount + 1,
      chunkSize: deps.chunkSize,
      maxLinesPerBatch: batchSize,
    })) {
      const records: NormalizedRecord[] = [];
      const failures: Array<{ line: number; reason: string }> = [];
      for (const line of lines) {
        if (line.text.trim() === '') continue;
        try {
          const result = adapter.parseLine(line.text, { source, lineNumber: line.lineNumber });
          if (result.ok) records.push(...result.records);
          else failures.push({ line: line.lineNumber, reason: result.reason });
        } catch (error) {
          failures.push({ line: line.lineNumber, reason: `parser threw: ${errorMessage(error)}` });
        }
      }
      const last = lines[lines.length - 1];
      if (!last) continue;
      if (replacing) {
        replacement.push({ records, failures, count: lines.length });
      } else {
        // Records, errors, cursor and rebuild marker commit together.
        withTransaction(db, () => {
          writer.write(records);
          markPending(records);
          for (const failure of failures) recordImportError(db, source.fileKey, failure.line, failure.reason, now().toISOString());
          upsertSourceFile(db, { ...identity, byteOffset: last.endOffset, lineCount: last.lineNumber, sizeBytes, mtimeMs });
        });
        touch(run, records);
        run.summary.linesProcessed += lines.length;
        run.summary.importErrors += failures.length;
      }
      offset = last.endOffset;
      lineCount = last.lineNumber;
    }

    if (replacing) {
      // Keep the previous parse intact until its replacement can commit in full. Invalidate
      // fork neighbours before removing message ids that used to connect the sessions.
      const neighbours = findSessionsSharingMessages(db, [source.sessionId]);
      withTransaction(db, () => {
        clearSourceRecords(db, source.fileKey, source.sessionId, source.role, source.agentId);
        clearImportErrors(db, source.fileKey);
        for (const batch of replacement) {
          writer.write(batch.records);
          markPending(batch.records);
          for (const failure of batch.failures) recordImportError(db, source.fileKey, failure.line, failure.reason, now().toISOString());
        }
        for (const id of [source.sessionId, ...neighbours]) {
          db.prepare('INSERT OR IGNORE INTO pending_session_builds (session_id) VALUES (?)').run(id);
        }
        upsertSourceFile(db, { ...identity, byteOffset: offset, lineCount, sizeBytes: fileStat.sizeBytes, mtimeMs: fileStat.mtimeMs });
      });
      for (const batch of replacement) {
        touch(run, batch.records);
        run.summary.linesProcessed += batch.count;
        run.summary.importErrors += batch.failures.length;
      }
    }

    sizeBytes = fileStat.sizeBytes;
    mtimeMs = fileStat.mtimeMs;
    withTransaction(db, () => {
      upsertSourceFile(db, { ...identity, byteOffset: offset, lineCount, sizeBytes, mtimeMs });
    });
    run.summary.filesIngested += 1;
  }

  async function safeIngestFile(adapter: ProviderAdapter, source: SourceFile, run: RunState): Promise<void> {
    try {
      await ingestFile(adapter, source, run);
    } catch (error) {
      const message = errorMessage(error);
      run.summary.errors.push(`${source.fileKey}: ${message}`);
      try {
        const known = getSourceFile(db, source.fileKey);
        if (known) setLastError(db, source.fileKey, message);
        else upsertSourceFile(db, { ...newSourceFileState(source, adapter.parserVersion), lastError: message, lastScannedAt: now().toISOString() });
      } catch (inner) {
        run.summary.errors.push(`${source.fileKey}: could not record error: ${errorMessage(inner)}`);
      }
    }
  }

  function rebuildSessions(run: RunState): void {
    const pending = db.prepare('SELECT session_id FROM pending_session_builds').all();
    const sessionIds = new Set([...run.affectedSessions, ...pending.map((r) => String(r.session_id))]);
    if (sessionIds.size === 0) return;
    // Set iteration includes newly added ids, so transitive fork ancestors are retained.
    for (const id of sessionIds) {
      for (const neighbour of findSessionsSharingMessages(db, [id])) sessionIds.add(neighbour);
    }

    for (const id of sessionIds) db.prepare('INSERT OR IGNORE INTO pending_session_builds (session_id) VALUES (?)').run(id);
    let relations: ForkRelation[];
    try {
      relations = core.resolveForks([...sessionIds].sort().map((id) => loadForkResolutionInput(db, id)));
    } catch (error) {
      run.summary.errors.push(`resolveForks: ${errorMessage(error)}`);
      return;
    }

    const builtAt = now().toISOString();
    for (const sessionId of [...sessionIds].sort()) {
      const provider = sessionProvider(db, sessionId);
      if (!provider) continue;
      try {
        const input = loadSessionBuildInput(db, provider, sessionId, relations, builtAt);
        writeDerivedSession(db, core.buildSession(input), builtAt);
        db.prepare('DELETE FROM pending_session_builds WHERE session_id = ?').run(sessionId);
        run.summary.sessionsRebuilt += 1;
      } catch (error) {
        run.summary.errors.push(`session ${sessionId}: ${errorMessage(error)}`);
      }
    }
  }

  async function runAll(): Promise<IngestSummary> {
    const started = Date.now();
    const run = newRun();
    for (const adapter of adapters) {
      let sources: SourceFile[];
      try {
        sources = await adapter.discover();
      } catch (error) {
        run.summary.errors.push(`${adapter.id} discover: ${errorMessage(error)}`);
        continue;
      }
      const seen = new Set<string>();
      for (const source of sources) {
        seen.add(source.fileKey);
        await safeIngestFile(adapter, source, run);
      }
      for (const known of listSourceFiles(db, adapter.id)) {
        if (!seen.has(known.fileKey) && !known.missingOnDisk) {
          setMissingOnDisk(db, known.fileKey, true);
          run.summary.filesMissing += 1;
        }
      }
    }
    rebuildSessions(run);
    run.summary.elapsedMs = Date.now() - started;
    return run.summary;
  }

  async function runPaths(paths: string[]): Promise<IngestSummary> {
    const started = Date.now();
    const run = newRun();
    const handled = new Set<string>();
    for (const rawPath of paths) {
      const isMeta = rawPath.endsWith(META_SUFFIX);
      const transcriptPath = isMeta ? rawPath.slice(0, -META_SUFFIX.length) + '.jsonl' : rawPath;
      for (const adapter of adapters) {
        const source = adapter.classify(rawPath) ?? (isMeta ? adapter.classify(transcriptPath) : null);
        if (!source) continue;
        if (handled.has(source.fileKey)) break;
        handled.add(source.fileKey);
        await safeIngestFile(adapter, source, run);
        break;
      }
    }
    rebuildSessions(run);
    run.summary.elapsedMs = Date.now() - started;
    return run.summary;
  }

  // Runs never overlap: the watcher, the periodic scan and manual syncs share one queue.
  let queue: Promise<unknown> = Promise.resolve();
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task, task);
    queue = result.catch(() => undefined);
    return result;
  }

  return {
    ingestAll: () => enqueue(runAll),
    ingestPaths: (paths) => enqueue(() => runPaths(paths)),
  };
}
