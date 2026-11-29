import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createIngestService, type IngestService } from '@/collection/ingest-service';
import { openDatabase } from '@/persistence/db';
import { createFakeAdapter, createFakeCore, makeTempDir, reqLine, type FakeCore } from '../helpers/fakes';

let root: string;
let dbDir: string;
let db: DatabaseSync;
let core: FakeCore;
let adapter: ReturnType<typeof createFakeAdapter>;
let service: IngestService;

function make(options: { batchSize?: number } = {}): void {
  service = createIngestService({ db, adapters: [adapter], core, ...options });
}

beforeEach(() => {
  root = makeTempDir('stt-root-');
  dbDir = makeTempDir('stt-db-');
  db = openDatabase(path.join(dbDir, 'test.db'));
  core = createFakeCore();
  adapter = createFakeAdapter(root);
  make();
});
afterEach(() => {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(dbDir, { recursive: true, force: true });
});

const write = (name: string, lines: string[]) => fs.writeFileSync(path.join(root, name), lines.join('\n') + '\n');
const append = (name: string, text: string) => fs.appendFileSync(path.join(root, name), text);
const table = (name: string) => db.prepare(`SELECT * FROM ${name} ORDER BY 1, 2`).all();
const cursor = (key: string) => db.prepare('SELECT * FROM source_files WHERE file_key = ?').get(key) as Record<string, number | string | null>;
const snapshot = () => ({
  model_requests: table('model_requests'),
  import_errors: table('import_errors').map(({ id: _id, occurred_at: _t, ...rest }) => rest),
  sessions: table('sessions').map(({ built_at: _b, ...rest }) => rest),
  files: table('source_files').map(({ last_scanned_at: _s, ...rest }) => rest),
});

describe('ingestAll', () => {
  it('imports files, builds sessions and is idempotent', async () => {
    write('s1.jsonl', [reqLine('m1', 5), reqLine('m2', 7)]);
    write('s2.jsonl', [reqLine('m3', 1)]);
    const first = await service.ingestAll();
    expect(first).toMatchObject({ filesScanned: 2, filesIngested: 2, linesProcessed: 3, sessionsRebuilt: 2, errors: [] });
    expect(table('model_requests')).toHaveLength(3);
    expect(db.prepare('SELECT output_tokens FROM sessions WHERE session_id = ?').get('s1')).toEqual({ output_tokens: 12 });

    const before = snapshot();
    const second = await service.ingestAll();
    expect(second).toMatchObject({ filesSkipped: 2, filesIngested: 0, linesProcessed: 0, sessionsRebuilt: 0 });
    expect(snapshot()).toEqual(before);

    // A forced full re-parse (parser version bump) also yields identical rows.
    adapter.version = '2';
    const third = await service.ingestAll();
    expect(third.linesProcessed).toBe(3);
    const after = snapshot();
    expect({ ...after, files: [] }).toEqual({ ...before, files: [] });
  });

  it('only processes appended lines and resumes after a partial line', async () => {
    write('s1.jsonl', [reqLine('m1', 5)]);
    await service.ingestAll();
    append('s1.jsonl', reqLine('m2', 6).slice(0, 10)); // partial line, no newline
    const partial = await service.ingestAll();
    expect(partial.linesProcessed).toBe(0);
    expect(table('model_requests')).toHaveLength(1);

    append('s1.jsonl', reqLine('m2', 6).slice(10) + '\n' + reqLine('m3', 1) + '\n');
    const rest = await service.ingestAll();
    expect(rest.linesProcessed).toBe(2);
    expect(table('model_requests')).toHaveLength(3);
    expect(cursor('s1.jsonl')).toMatchObject({ line_count: 3, byte_offset: fs.statSync(path.join(root, 's1.jsonl')).size });
    expect(rest.sessionsRebuilt).toBe(1);
  });

  it('merges split records of one message into one row across batches', async () => {
    write('s1.jsonl', [reqLine('m1', 3), reqLine('other', 1), reqLine('m1', 9)]);
    make({ batchSize: 2 });
    await service.ingestAll();
    const rows = db.prepare('SELECT output_tokens, line FROM model_requests WHERE message_id = ?').all('m1');
    expect(rows).toEqual([{ output_tokens: 9, line: 1 }]);
  });

  it('records malformed lines and keeps going', async () => {
    write('s1.jsonl', [reqLine('m1', 1), '{not json', JSON.stringify({ t: 'zzz' }), reqLine('m2', 2)]);
    const summary = await service.ingestAll();
    expect(summary.importErrors).toBe(2);
    expect(table('model_requests')).toHaveLength(2);
    expect(table('import_errors').map((e) => [e.line, e.reason])).toEqual([[2, 'invalid json'], [3, 'unsupported line']]);
    await service.ingestAll();
    expect(table('import_errors')).toHaveLength(2);
  });

  it('clears stale errors and re-reads from 0 when the file is replaced by a shorter one', async () => {
    write('s1.jsonl', [reqLine('m1', 1), 'garbage', reqLine('m2', 2)]);
    await service.ingestAll();
    expect(table('import_errors')).toHaveLength(1);
    fs.rmSync(path.join(root, 's1.jsonl'));
    write('s1.jsonl', [reqLine('m1', 1)]);
    const summary = await service.ingestAll();
    expect(summary.linesProcessed).toBe(1);
    expect(table('import_errors')).toHaveLength(0);
  });

  it('flags a deleted file as missing and keeps its data', async () => {
    write('s1.jsonl', [reqLine('m1', 1)]);
    await service.ingestAll();
    fs.rmSync(path.join(root, 's1.jsonl'));
    await service.ingestAll();
    expect(cursor('s1.jsonl').missing_on_disk).toBe(1);
    expect(table('model_requests')).toHaveLength(1);
    expect(table('sessions')).toHaveLength(1);
    write('s1.jsonl', [reqLine('m1', 1)]);
    await service.ingestAll();
    expect(cursor('s1.jsonl').missing_on_disk).toBe(0);
  });

  it('isolates a failing file and records last_error', async () => {
    write('a.jsonl', [reqLine('m1', 1)]);
    write('b.jsonl', [reqLine('m2', 2)]);
    const original = adapter.parseLine;
    adapter.parseLine = (line, ctx) => {
      const result = original(line, ctx);
      if (result.ok && ctx.source.sessionId === 'a') {
        // Breaks the NOT NULL constraint of model_requests.
        return { ok: true, records: result.records.map((r) => ({ ...r, sessionId: undefined as unknown as string })) };
      }
      return result;
    };
    const summary = await service.ingestAll();
    expect(summary.errors).toHaveLength(1);
    expect(summary.errors[0]).toContain('a.jsonl');
    expect(cursor('a.jsonl').last_error).toBeTruthy();
    expect(table('model_requests')).toHaveLength(1); // b.jsonl still imported
  });

  it('does not advance the offset when a batch fails (atomic batches)', async () => {
    write('s1.jsonl', [reqLine('m1', 1), reqLine('m2', 2), reqLine('m3', 3), reqLine('m4', 4)]);
    const original = adapter.parseLine;
    adapter.parseLine = (line, ctx) => {
      const result = original(line, ctx);
      if (result.ok && ctx.lineNumber === 4) {
        return { ok: true, records: result.records.map((r) => ({ ...r, model: null as unknown as string })) };
      }
      return result;
    };
    make({ batchSize: 2 });
    const summary = await service.ingestAll();
    expect(summary.errors).toHaveLength(1);
    // Batch 1 (lines 1-2) committed, batch 2 (lines 3-4) rolled back as a whole.
    expect(table('model_requests')).toHaveLength(2);
    const state = cursor('s1.jsonl');
    expect(state.line_count).toBe(2);
    expect(state.byte_offset).toBe(Buffer.byteLength(reqLine('m1', 1)) + Buffer.byteLength(reqLine('m2', 2)) + 2);

    adapter.parseLine = original;
    const retry = await service.ingestAll();
    expect(retry.linesProcessed).toBe(2);
    expect(table('model_requests')).toHaveLength(4);
    expect(cursor('s1.jsonl').last_error).toBeNull();
  });

  it('retries a failed derived build after service restart without rereading the transcript', async () => {
    write('s1.jsonl', [reqLine('m1', 5)]);
    const build = core.buildSession;
    core.buildSession = () => { throw new Error('temporary build failure'); };
    expect((await service.ingestAll()).errors).toContain('session s1: temporary build failure');
    expect(table('sessions')).toHaveLength(0);
    core.buildSession = build;
    make(); // The retry must survive losing all in-memory state.
    const retry = await service.ingestAll();
    expect(retry).toMatchObject({ linesProcessed: 0, sessionsRebuilt: 1, errors: [] });
    expect(table('sessions')[0]?.output_tokens).toBe(5);
  });

  it('does not publish unadjusted fork totals when fork resolution fails and retries later', async () => {
    write('parent.jsonl', [reqLine('m1', 5)]);
    await service.ingestAll();
    write('child.jsonl', [reqLine('m1', 5), reqLine('m2', 2)]);
    const resolve = core.resolveForks;
    core.resolveForks = () => { throw new Error('temporary resolution failure'); };
    const failed = await service.ingestAll();
    expect(failed.errors).toContain('resolveForks: temporary resolution failure');
    expect(db.prepare('SELECT * FROM sessions WHERE session_id = ?').get('child')).toBeUndefined();
    core.resolveForks = resolve;
    core.relations = [{ parentSessionId: 'parent', childSessionId: 'child', inheritedMessageIds: ['m1'], parentReportAtBranchLine: null }];
    make();
    expect((await service.ingestAll()).sessionsRebuilt).toBe(2);
    expect(db.prepare('SELECT output_tokens FROM sessions WHERE session_id = ?').get('child')).toEqual({ output_tokens: 2 });
  });

  it('passes fork relations and inherited ids to core, rebuilding sessions that share messages', async () => {
    write('parent.jsonl', [reqLine('m1', 1), reqLine('m2', 2)]);
    await service.ingestAll();
    core.relations = [{ parentSessionId: 'parent', childSessionId: 'child', inheritedMessageIds: ['m1'], parentReportAtBranchLine: null }];
    write('child.jsonl', [reqLine('m1', 1), reqLine('m9', 5)]);
    core.builtInputs.length = 0;
    await service.ingestAll();
    const child = core.builtInputs.find((i) => i.sessionId === 'child');
    expect(child?.inheritedMessageIds).toEqual(['m1']);
    expect(child?.forkParent).toEqual({ sessionId: 'parent', reportAtBranch: null });
    // The parent was rebuilt too because it shares a message id with the changed child.
    expect(core.builtInputs.map((i) => i.sessionId).sort()).toEqual(['child', 'parent']);
  });
});

describe('ingestPaths', () => {
  it('ingests only the given paths and ignores unknown ones', async () => {
    write('a.jsonl', [reqLine('m1', 1)]);
    write('b.jsonl', [reqLine('m2', 2)]);
    const summary = await service.ingestPaths([path.join(root, 'a.jsonl'), path.join(root, 'notes.txt')]);
    expect(summary.filesScanned).toBe(1);
    expect(table('model_requests')).toHaveLength(1);
  });

  it('marks a removed file as missing', async () => {
    write('a.jsonl', [reqLine('m1', 1)]);
    await service.ingestPaths([path.join(root, 'a.jsonl')]);
    fs.rmSync(path.join(root, 'a.jsonl'));
    await service.ingestPaths([path.join(root, 'a.jsonl')]);
    expect(cursor('a.jsonl').missing_on_disk).toBe(1);
  });
});

describe('subagent metadata recovery', () => {
  it('reads a late sidecar on a full scan even when the transcript is unchanged', async () => {
    write('s1.jsonl', [reqLine('m1', 5)]);
    const classify = adapter.classify;
    adapter.classify = (p) => {
      const source = classify(p);
      return source ? { ...source, role: 'subagent', agentId: 'ag1' } : null;
    };
    adapter.discover = async () => [adapter.classify(path.join(root, 's1.jsonl'))!];
    await service.ingestAll();
    adapter.readSidecar = async () => [{
      kind: 'agent_run', provider: 'claude-code', sessionId: 's1', agentId: 'ag1',
      parentToolUseId: 'spawn', agentType: null, description: null, model: null, depth: 1,
    }];
    const recovered = await service.ingestAll();
    expect(table('agent_runs')).toHaveLength(1);
    expect(recovered.sessionsRebuilt).toBe(1);
  });
});

describe('full reparse consistency', () => {
  it('removes requests no longer present and permits corrected usage to decrease', async () => {
    write('s1.jsonl', [reqLine('m1', 90), reqLine('m2', 80)]);
    write('s2.jsonl', [reqLine('keep', 7)]);
    await service.ingestAll();
    write('s1.jsonl', [reqLine('m1', 3)]);
    const result = await service.ingestAll();
    expect(result.errors).toEqual([]);
    expect(db.prepare('SELECT message_id, output_tokens FROM model_requests ORDER BY message_id').all()).toEqual([
      { message_id: 'keep', output_tokens: 7 }, { message_id: 'm1', output_tokens: 3 },
    ]);
    expect(db.prepare('SELECT output_tokens FROM sessions WHERE session_id = ?').get('s1')).toEqual({ output_tokens: 3 });
  });

  it('rebuilds an emptied file and preserves unrelated sessions', async () => {
    write('s1.jsonl', [reqLine('m1', 9)]);
    write('s2.jsonl', [reqLine('keep', 7)]);
    await service.ingestAll();
    fs.writeFileSync(path.join(root, 's1.jsonl'), '');
    expect((await service.ingestAll()).errors).toEqual([]);
    expect(db.prepare('SELECT output_tokens FROM sessions WHERE session_id = ?').get('s1')).toEqual({ output_tokens: 0 });
    expect(db.prepare('SELECT output_tokens FROM sessions WHERE session_id = ?').get('s2')).toEqual({ output_tokens: 7 });
  });

  it('replaces old parse results after a parser upgrade rather than merging them', async () => {
    write('s1.jsonl', [reqLine('m1', 9)]);
    await service.ingestAll();
    const parse = adapter.parseLine;
    adapter.version = '2';
    adapter.parseLine = (line, ctx) => {
      const result = parse(line, ctx);
      if (result.ok) for (const r of result.records) if (r.kind === 'model_request') r.usage.outputTokens = 3;
      return result;
    };
    expect((await service.ingestAll()).errors).toEqual([]);
    expect(table('model_requests')[0]?.output_tokens).toBe(3);
  });
});

it('imports rewritten complete lines when size and inode are unchanged', async () => {
  write('s1.jsonl', [reqLine('m1', 9)]);
  await service.ingestAll();
  const old = fs.statSync(path.join(root, 's1.jsonl'));
  write('s1.jsonl', [reqLine('m1', 3)]);
  fs.utimesSync(path.join(root, 's1.jsonl'), old.atime, new Date(old.mtimeMs + 2000));
  expect((await service.ingestAll()).linesProcessed).toBe(1);
  expect(table('model_requests')[0]?.output_tokens).toBe(3);
});

it('rolls back an entire replacement when its later batch fails', async () => {
  write('s1.jsonl', [reqLine('original', 99)]);
  await service.ingestAll();
  const before = table('model_requests');
  write('s1.jsonl', [reqLine('m1', 1), reqLine('m2', 2), reqLine('m3', 3)]);
  adapter.version = '2';
  const parse = adapter.parseLine;
  adapter.parseLine = (line, ctx) => {
    const result = parse(line, ctx);
    if (result.ok && ctx.lineNumber === 3) for (const r of result.records) if (r.kind === 'model_request') r.model = null as unknown as string;
    return result;
  };
  make({ batchSize: 1 });
  expect((await service.ingestAll()).errors).toHaveLength(1);
  expect(table('model_requests')).toEqual(before);
  expect(cursor('s1.jsonl').parser_version).toBe('1');
  adapter.parseLine = parse;
  expect((await service.ingestAll()).errors).toEqual([]);
  expect(table('model_requests')).toHaveLength(3);
});

it('resolves the complete connected fork family during an incremental import', async () => {
  write('a.jsonl', [reqLine('m1', 1)]);
  write('b.jsonl', [reqLine('m1', 1), reqLine('m2', 2)]);
  // A compacted descendant can share recent messages with b but none with a.
  write('c.jsonl', [reqLine('m2', 2), reqLine('m3', 3)]);
  await service.ingestAll();
  core.resolveInputs.length = 0;
  append('c.jsonl', reqLine('m4', 4) + '\n');
  await service.ingestPaths([path.join(root, 'c.jsonl')]);
  expect(core.resolveInputs[0]?.map((input) => input.sessionId)).toEqual(['a', 'b', 'c']);
});

it('serializes overlapping full and path imports without processing a line twice', async () => {
  write('s1.jsonl', [reqLine('m1', 3), reqLine('m1', 9), reqLine('m2', 2)]);
  const results = await Promise.all([
    service.ingestAll(), service.ingestPaths([path.join(root, 's1.jsonl')]), service.ingestAll(),
  ]);
  expect(results.flatMap((r) => r.errors)).toEqual([]);
  expect(results.reduce((sum, r) => sum + r.linesProcessed, 0)).toBe(3);
  expect(table('model_requests')).toHaveLength(2);
  expect(table('sessions')[0]?.output_tokens).toBe(11);
});
