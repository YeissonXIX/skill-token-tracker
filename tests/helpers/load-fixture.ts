import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveForks } from '@/core/session/forks';
import type {
  ForkResolutionInput,
  ModelRequestRecord,
  NormalizedRecord,
  ProviderReportRecord,
  SessionBuildInput,
} from '@/core/domain/types';
import { createClaudeCodeAdapter } from '@/providers/claude-code/adapter';
import type { ProviderAdapter } from '@/providers/types';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'claude-code');

export const NOW = '2026-11-29T13:00:00.000Z';

export interface LoadedFixture {
  adapter: ProviderAdapter;
  /** Raw (not deduplicated) records per session, in file order, sidecars last. */
  records: Map<string, NormalizedRecord[]>;
  errors: Array<{ fileKey: string; line: number; reason: string }>;
  /** SessionBuildInput per session, with fork relations resolved. */
  inputs: Map<string, SessionBuildInput>;
}

export function fixtureProjectsDir(name: string): string {
  return path.join(FIXTURES, name, 'projects');
}

/** Loads a fixture directory through the Claude Code adapter and assembles SessionBuildInput per session. */
export async function loadFixture(name: string): Promise<LoadedFixture> {
  const adapter = createClaudeCodeAdapter({ projectsDir: fixtureProjectsDir(name) });
  const records = new Map<string, NormalizedRecord[]>();
  const errors: LoadedFixture['errors'] = [];
  const forkInputs: ForkResolutionInput[] = [];

  for (const source of await adapter.discover()) {
    const text = await readFile(source.absolutePath, 'utf8');
    const lines = text.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    const parsed: NormalizedRecord[] = [];
    lines.forEach((line, i) => {
      const result = adapter.parseLine(line, { source, lineNumber: i + 1 });
      if (result.ok) parsed.push(...result.records);
      else errors.push({ fileKey: source.fileKey, line: i + 1, reason: result.reason });
    });
    const sidecar = await adapter.readSidecar(source);
    const list = records.get(source.sessionId) ?? [];
    records.set(source.sessionId, [...list, ...parsed, ...sidecar]);

    if (source.role === 'main') {
      const requests = new Map<string, number>();
      for (const r of parsed) {
        if (r.kind === 'model_request' && !requests.has(r.messageId)) requests.set(r.messageId, r.position.line);
      }
      forkInputs.push({
        sessionId: source.sessionId,
        fileBirthtimeMs: null,
        requests: [...requests].map(([messageId, line]) => ({ messageId, line })),
        reportLines: parsed.filter((r) => r.kind === 'provider_report').map((r) => (r as ProviderReportRecord).position.line),
      });
    }
  }

  const relations = resolveForks(forkInputs);
  const inputs = new Map<string, SessionBuildInput>();
  for (const [sessionId, list] of records) {
    const relation = relations.find((r) => r.childSessionId === sessionId);
    const parentReport = relation
      ? (records.get(relation.parentSessionId) ?? []).find(
          (r): r is ProviderReportRecord => r.kind === 'provider_report' && r.position.line === relation.parentReportAtBranchLine,
        )
      : undefined;
    inputs.set(sessionId, {
      provider: 'claude-code',
      sessionId,
      records: list,
      inheritedMessageIds: relation?.inheritedMessageIds ?? [],
      forkParent: relation ? { sessionId: relation.parentSessionId, reportAtBranch: parentReport?.byModel ?? null } : null,
      now: NOW,
    });
  }
  return { adapter, records, errors, inputs };
}

export function requestsOf(records: NormalizedRecord[]): ModelRequestRecord[] {
  return records.filter((r): r is ModelRequestRecord => r.kind === 'model_request');
}
