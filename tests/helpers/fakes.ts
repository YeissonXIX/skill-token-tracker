import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ForkRelation,
  ForkResolutionInput,
  ModelRequestRecord,
  SessionBuildInput,
  SessionModel,
  TokenUsage,
} from '@/core/domain/types';
import type { CoreApi } from '@/collection/ingest-service';
import type { LineParseResult, ParseContext, ProviderAdapter, SourceFile } from '@/providers/types';

export function usage(partial: Partial<TokenUsage> = {}): TokenUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 0,
    thinkingTokens: 0,
    ...partial,
  };
}

export function makeTempDir(prefix = 'stt-test-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function request(partial: Partial<ModelRequestRecord> = {}): ModelRequestRecord {
  return {
    kind: 'model_request',
    provider: 'claude-code',
    messageId: 'm1',
    requestId: null,
    sessionId: 's1',
    agentId: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: '2026-01-01T00:00:01.000Z',
    requestRef: null,
    position: { fileKey: 'p/s1.jsonl', line: 1 },
    model: 'claude-test',
    usage: usage({ inputTokens: 1, outputTokens: 2 }),
    usageSource: 'top_level',
    stopReason: null,
    skillName: null,
    stepMarkers: [],
    narrationPreview: null,
    toolUseIds: [],
    ...partial,
  };
}

/** Same semantics as core's mergeModelRequest, kept local so tests do not depend on core. */
export function fakeMerge(a: ModelRequestRecord, b: ModelRequestRecord): ModelRequestRecord {
  const max = (x: number, y: number) => Math.max(x, y);
  return {
    ...a,
    startedAt: a.startedAt <= b.startedAt ? a.startedAt : b.startedAt,
    endedAt: a.endedAt >= b.endedAt ? a.endedAt : b.endedAt,
    position: a.position.line <= b.position.line ? a.position : b.position,
    usage: {
      inputTokens: max(a.usage.inputTokens, b.usage.inputTokens),
      outputTokens: max(a.usage.outputTokens, b.usage.outputTokens),
      cacheReadTokens: max(a.usage.cacheReadTokens, b.usage.cacheReadTokens),
      cacheWrite5mTokens: max(a.usage.cacheWrite5mTokens, b.usage.cacheWrite5mTokens),
      cacheWrite1hTokens: max(a.usage.cacheWrite1hTokens, b.usage.cacheWrite1hTokens),
      thinkingTokens: max(a.usage.thinkingTokens, b.usage.thinkingTokens),
    },
    stepMarkers: [...new Set([...a.stepMarkers, ...b.stepMarkers])],
    toolUseIds: [...new Set([...a.toolUseIds, ...b.toolUseIds])],
    narrationPreview: a.narrationPreview ?? b.narrationPreview,
    stopReason: b.stopReason ?? a.stopReason,
  };
}

export function fakeSession(sessionId: string, total: TokenUsage, model = 'claude-test'): SessionModel {
  return {
    key: `claude-code:${sessionId}`,
    provider: 'claude-code',
    sessionId,
    title: sessionId,
    titleSource: 'fallback',
    projectPath: null,
    projectName: null,
    gitBranch: null,
    cliVersion: null,
    firstActivityAt: '2026-01-01T00:00:00.000Z',
    lastActivityAt: '2026-01-01T00:00:01.000Z',
    durationMs: 0,
    forkedFromSessionId: null,
    inheritedMessageCount: 0,
    models: [model],
    tasks: [],
    usage: total,
    reconciliation: {
      status: 'floor',
      transcriptByModel: { [model]: total },
      reportedByModel: null,
      auxiliaryByModel: {},
      note: null,
    },
    modelRequestCount: 0,
    toolCallCount: 0,
    requestsWithoutUsage: 0,
  };
}

export interface FakeCore extends CoreApi {
  builtInputs: SessionBuildInput[];
  relations: ForkRelation[];
  resolveInputs: ForkResolutionInput[][];
}

/** buildSession sums the usage of the session's model requests. */
export function createFakeCore(): FakeCore {
  const core: FakeCore = {
    builtInputs: [],
    relations: [],
    resolveInputs: [],
    mergeModelRequest: fakeMerge,
    resolveForks(inputs) {
      core.resolveInputs.push(inputs);
      return core.relations;
    },
    buildSession(input) {
      core.builtInputs.push(input);
      const total = usage();
      for (const record of input.records) {
        if (record.kind === 'model_request' && !input.inheritedMessageIds.includes(record.messageId)) {
          total.inputTokens += record.usage.inputTokens;
          total.outputTokens += record.usage.outputTokens;
        }
      }
      return fakeSession(input.sessionId, total);
    },
  };
  return core;
}

/**
 * Fake provider. Files are `<root>/<sessionId>.jsonl`; each line is JSON:
 * {"t":"req","id":"m1","s":"s1","in":1,"out":2,"at":"..."} -> model request; anything else is malformed.
 */
export function createFakeAdapter(root: string, parserVersion = '1'): ProviderAdapter & { version: string } {
  const adapter = {
    id: 'claude-code' as const,
    version: parserVersion,
    get parserVersion() {
      return adapter.version;
    },
    roots: () => [root],
    async discover(): Promise<SourceFile[]> {
      return fs
        .readdirSync(root)
        .filter((name) => name.endsWith('.jsonl'))
        .sort()
        .map((name) => sourceFor(root, path.join(root, name)));
    },
    classify: (absolutePath: string): SourceFile | null => (absolutePath.endsWith('.jsonl') ? sourceFor(root, absolutePath) : null),
    parseLine(line: string, context: ParseContext): LineParseResult {
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        return { ok: false, reason: 'invalid json' };
      }
      if (typeof value !== 'object' || value === null) return { ok: false, reason: 'not an object' };
      const obj = value as { t?: string; id?: string; s?: string; in?: number; out?: number; at?: string };
      if (obj.t !== 'req' || !obj.id) return { ok: false, reason: 'unsupported line' };
      const at = obj.at ?? '2026-01-01T00:00:00.000Z';
      return {
        ok: true,
        records: [
          request({
            messageId: obj.id,
            sessionId: obj.s ?? context.source.sessionId,
            startedAt: at,
            endedAt: at,
            position: { fileKey: context.source.fileKey, line: context.lineNumber },
            usage: usage({ inputTokens: obj.in ?? 0, outputTokens: obj.out ?? 0 }),
          }),
        ],
      };
    },
    async readSidecar(): Promise<[]> {
      return [];
    },
  };
  return adapter;
}

function sourceFor(root: string, absolutePath: string): SourceFile {
  const fileKey = path.relative(root, absolutePath);
  return {
    provider: 'claude-code',
    absolutePath,
    fileKey,
    sessionId: path.basename(absolutePath, '.jsonl'),
    role: 'main',
    agentId: null,
  };
}

export function reqLine(id: string, out: number, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ t: 'req', id, in: 1, out, ...extra });
}
