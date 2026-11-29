import fs from 'node:fs';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { openDatabase } from '@/persistence/db';
import { createRecordWriter } from '@/persistence/records-repo';
import { writeDerivedSession } from '@/persistence/derived-repo';
import { newSourceFileState, upsertSourceFile } from '@/persistence/source-files-repo';
import { fakeMerge, fakeSession, makeTempDir, usage } from '../helpers/fakes';

vi.mock('@/verification/claude-usage', () => ({ runClaudeUsage: vi.fn() }));
import { runClaudeUsage } from '@/verification/claude-usage';
import { verifyUsage } from '@/services/usage-verification';

afterEach(() => vi.resetAllMocks());

it('compares the report and transcript from the same snapshot when a sync completes during /usage', async () => {
  const db = openDatabase(':memory:');
  const root = makeTempDir('stt-verify-race-');
  const sessionId = 'aaaaaaaa-0000-4000-8000-000000000001';
  const fileKey = `${sessionId}.jsonl`;
  const main = path.join(root, fileKey);
  fs.writeFileSync(main, '{}\n');
  try {
    upsertSourceFile(db, newSourceFileState({ provider: 'claude-code', absolutePath: main, fileKey, sessionId, role: 'main', agentId: null }, '2'));
    const oldUsage = usage({ inputTokens: 10, outputTokens: 20 });
    writeDerivedSession(db, fakeSession(sessionId, oldUsage), 'before');
    const writer = createRecordWriter(db, fakeMerge);
    writer.write([{ kind: 'provider_report', provider: 'claude-code', sessionId, position: { fileKey, line: 1 }, byModel: { 'claude-test': oldUsage } }]);
    vi.mocked(runClaudeUsage).mockImplementation(async () => {
      // The CLI copy already contains the old snapshot; a concurrent sync imports the next one.
      writer.write([{ kind: 'provider_report', provider: 'claude-code', sessionId, position: { fileKey, line: 2 }, byModel: { 'claude-test': usage({ inputTokens: 30, outputTokens: 40 }) } }]);
      return { byModel: { 'claude-test': { inputTokens: 10, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 } },
        checkedAt: 'now', modelRequests: 0, apiDurationMs: 0 };
    });
    const result = await verifyUsage(`claude-code:${sessionId}`, db);
    expect(result.verdict).toBe('match');
    expect(result.rows.find((r) => r.category === 'input')).toMatchObject({ trackerReport: 10, trackerTranscript: 10, claude: 10 });
  } finally {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
