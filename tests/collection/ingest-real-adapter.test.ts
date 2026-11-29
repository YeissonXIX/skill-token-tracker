import fs, { existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDir } from '../helpers/fakes';

const adapterFile = path.join(process.cwd(), 'src/providers/claude-code/adapter.ts');
const coreFile = path.join(process.cwd(), 'src/core/session/build-session.ts');
const fixtures = path.join(process.cwd(), 'tests/fixtures/claude-code');

describe.skipIf(!existsSync(adapterFile) || !existsSync(coreFile) || !existsSync(fixtures))('ingest with the real Claude Code adapter', () => {
  let dbDir: string;
  beforeEach(() => {
    dbDir = makeTempDir('stt-real-');
  });
  afterEach(() => fs.rmSync(dbDir, { recursive: true, force: true }));

  const scenarios = existsSync(fixtures) ? fs.readdirSync(fixtures).filter((n) => existsSync(path.join(fixtures, n, 'projects'))) : [];

  it.each(scenarios)('ingests scenario %s and re-ingesting changes nothing', async (scenario) => {
    const { openDatabase } = await import('@/persistence/db');
    const { createIngestService } = await import('@/collection/ingest-service');
    const { createClaudeCodeAdapter } = await import('@/providers/claude-code/adapter');
    const { buildSession, resolveForks, mergeModelRequest } = await import('@/core');

    const db = openDatabase(path.join(dbDir, `${scenario}.db`));
    try {
      const service = createIngestService({
        db,
        adapters: [createClaudeCodeAdapter({ projectsDir: path.join(fixtures, scenario, 'projects') })],
        core: { buildSession, resolveForks, mergeModelRequest },
      });
      const dump = () => {
        const tables = ['model_requests', 'user_turns', 'tool_calls', 'agent_runs', 'requests_sent', 'session_events', 'provider_reports', 'session_meta', 'import_errors', 'tasks'];
        const out: Record<string, unknown> = {};
        for (const t of tables) out[t] = db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2, 3`).all();
        out.sessions = db.prepare('SELECT * FROM sessions ORDER BY session_key').all().map(({ built_at: _b, ...rest }) => rest);
        return out;
      };
      const first = await service.ingestAll();
      expect(first.errors).toEqual([]);
      expect(first.filesIngested).toBeGreaterThan(0);
      const before = dump();
      expect((before.model_requests as unknown[]).length).toBeGreaterThan(0);
      expect((before.sessions as unknown[]).length).toBeGreaterThan(0);

      const second = await service.ingestAll();
      expect(second.filesIngested).toBe(0);
      expect(dump()).toEqual(before);
    } finally {
      db.close();
    }
  });
});
