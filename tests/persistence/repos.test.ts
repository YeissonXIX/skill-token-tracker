import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NormalizedRecord } from '@/core/domain/types';
import { findSessionsSharingMessages, loadSessionBuildInput, loadSessionRecords } from '@/persistence/build-input-repo';
import { migrate, openDatabase } from '@/persistence/db';
import { auxiliaryTokens, primaryModel, writeDerivedSession } from '@/persistence/derived-repo';
import { createRecordWriter } from '@/persistence/records-repo';
import { upsertSourceFile, newSourceFileState } from '@/persistence/source-files-repo';
import { fakeMerge, fakeSession, request, usage } from '../helpers/fakes';

let db: DatabaseSync;
beforeEach(() => {
  db = openDatabase(':memory:');
});

function rows(table: string): Array<Record<string, unknown>> {
  return db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all();
}

describe('database', () => {
  it('applies the schema once and sets user_version', () => {
    const version = db.prepare('PRAGMA user_version').get();
    expect(version).toEqual({ user_version: 2 });
    expect(rows('sessions')).toEqual([]);
  });
});

describe('record writer', () => {
  it('merges split model request records into one row (max usage, ordered union)', () => {
    const writer = createRecordWriter(db, fakeMerge);
    writer.write([
      request({ position: { fileKey: 'f', line: 1 }, usage: usage({ outputTokens: 3 }), toolUseIds: ['t1'], endedAt: '2026-01-01T00:00:01.000Z' }),
    ]);
    writer.write([
      request({ position: { fileKey: 'f', line: 2 }, usage: usage({ outputTokens: 9 }), toolUseIds: ['t2'], endedAt: '2026-01-01T00:00:05.000Z' }),
    ]);
    const stored = rows('model_requests');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ output_tokens: 9, line: 1, ended_at: '2026-01-01T00:00:05.000Z', tool_use_ids_json: '["t1","t2"]' });
  });

  it('is idempotent when the same records are written again', () => {
    const writer = createRecordWriter(db, fakeMerge);
    const batch: NormalizedRecord[] = [request({ toolUseIds: ['t1'] }), request({ messageId: 'm2' })];
    writer.write(batch);
    const first = rows('model_requests');
    writer.write(batch);
    expect(rows('model_requests')).toEqual(first);
  });

  it('applies a tool result to its call regardless of order', () => {
    const writer = createRecordWriter(db, fakeMerge);
    const call: NormalizedRecord = {
      kind: 'tool_call', provider: 'claude-code', toolUseId: 't1', messageId: 'm1', sessionId: 's1', agentId: null,
      name: 'Bash', label: 'ls', at: '2026-01-01T00:00:00.000Z',
    };
    const result: NormalizedRecord = {
      kind: 'tool_result', provider: 'claude-code', toolUseId: 't1', sessionId: 's1', agentId: null,
      at: '2026-01-01T00:00:02.000Z', position: { fileKey: 'f', line: 4 }, status: 'error', resultBytes: 10, spawnedAgentId: null,
    };
    writer.write([call, result]);
    const callFirst = rows('tool_calls');
    db.exec('DELETE FROM tool_calls');
    writer.write([result, call]);
    writer.write([call]); // re-parse of the call must not erase the result
    expect(rows('tool_calls')).toEqual(callFirst);
    expect(callFirst).toHaveLength(1);
    expect(callFirst[0]).toMatchObject({ name: 'Bash', status: 'error', result_bytes: 10 });
  });

  it('keeps known agent_run fields when a later record has nulls', () => {
    const writer = createRecordWriter(db, fakeMerge);
    const base = { kind: 'agent_run' as const, provider: 'claude-code' as const, agentId: 'a1', sessionId: 's1', depth: 1 };
    writer.write([{ ...base, parentToolUseId: 't1', agentType: null, description: null, model: null }]);
    writer.write([{ ...base, parentToolUseId: null, agentType: 'Explore', description: 'look', model: null }]);
    expect(rows('agent_runs')[0]).toMatchObject({ parent_tool_use_id: 't1', agent_type: 'Explore', description: 'look' });
  });
});

describe('build input loader', () => {
  function seedFile(sessionId: string, fileKey: string) {
    upsertSourceFile(db, { ...newSourceFileState({ provider: 'claude-code', absolutePath: `/x/${fileKey}`, fileKey, sessionId, role: 'main', agentId: null }, '1'), birthtimeMs: 100 });
  }

  it('reassembles records and detects sessions sharing message ids', () => {
    const writer = createRecordWriter(db, fakeMerge);
    seedFile('parent', 'parent.jsonl');
    seedFile('child', 'child.jsonl');
    writer.write([
      request({ sessionId: 'parent', messageId: 'm1', position: { fileKey: 'parent.jsonl', line: 1 } }),
      request({ sessionId: 'child', messageId: 'm1', position: { fileKey: 'child.jsonl', line: 1 } }),
      request({ sessionId: 'child', messageId: 'm2', position: { fileKey: 'child.jsonl', line: 2 } }),
      request({ sessionId: 'other', messageId: 'm9', position: { fileKey: 'other.jsonl', line: 1 } }),
      { kind: 'provider_report', provider: 'claude-code', sessionId: 'parent', position: { fileKey: 'parent.jsonl', line: 2 }, byModel: { 'claude-test': usage({ outputTokens: 7 }) } },
    ]);
    expect(findSessionsSharingMessages(db, ['parent'])).toEqual(['child']);
    expect(findSessionsSharingMessages(db, ['other'])).toEqual([]);
    expect(loadSessionRecords(db, 'child').filter((r) => r.kind === 'model_request')).toHaveLength(2);

    const input = loadSessionBuildInput(
      db, 'claude-code', 'child',
      [{ parentSessionId: 'parent', childSessionId: 'child', inheritedMessageIds: ['m1'], parentReportAtBranchLine: 2 }],
      '2026-02-01T00:00:00.000Z',
    );
    expect(input.inheritedMessageIds).toEqual(['m1']);
    expect(input.forkParent).toEqual({ sessionId: 'parent', reportAtBranch: { 'claude-test': usage({ outputTokens: 7 }) } });

    const noReport = loadSessionBuildInput(
      db, 'claude-code', 'child',
      [{ parentSessionId: 'parent', childSessionId: 'child', inheritedMessageIds: ['m1'], parentReportAtBranchLine: null }],
      'now',
    );
    expect(noReport.forkParent?.reportAtBranch).toBeNull();
    expect(loadSessionBuildInput(db, 'claude-code', 'parent', [], 'now').forkParent).toBeNull();
  });
});

describe('derived writer', () => {
  it('maps session and tasks and replaces them on rewrite', () => {
    const session = fakeSession('s1', usage({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 100 }));
    session.reconciliation.transcriptByModel = {
      small: usage({ outputTokens: 1 }),
      big: usage({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 100 }),
    };
    session.reconciliation.auxiliaryByModel = { big: usage({ inputTokens: 2, outputTokens: 3 }), small: usage({ cacheReadTokens: 4 }) };
    session.tasks = [
      {
        id: 'claude-code:s1:0', sessionKey: session.key, ordinal: 0, promptId: 'p1', kind: 'prompt', title: 'T',
        startedAt: 'a', endedAt: 'b', durationMs: 5, durationSource: 'derived', status: 'completed', models: ['big'],
        skillNames: ['demo'], skillDefinitions: [], unmarkedDeclaredStepIds: [], segmentation: 'none',
        usage: usage({ inputTokens: 10, outputTokens: 5 }), usageByModel: { big: usage({ inputTokens: 10 }) },
        modelRequestCount: 1, toolCallCount: 2, agentRunCount: 0, steps: [], causalBuckets: [{ kind: 'inherited_context', tokens: 3 }],
      },
    ];
    expect(primaryModel(session)).toBe('big');
    expect(auxiliaryTokens(session)).toBe(9);

    writeDerivedSession(db, session, '2026-02-01T00:00:00.000Z');
    expect(rows('sessions')[0]).toMatchObject({
      session_key: 'claude-code:s1', primary_model: 'big', total_tokens: 115, auxiliary_tokens: 9, task_count: 1,
      reconciliation_status: 'floor', built_at: '2026-02-01T00:00:00.000Z',
    });
    const task = rows('tasks')[0] as Record<string, string | number>;
    expect(task).toMatchObject({ task_id: 'claude-code:s1:0', total_tokens: 15, tool_call_count: 2, skill_names_json: '["demo"]' });
    expect(JSON.parse(String(task.detail_json))).toMatchObject({ usageByModel: { big: { inputTokens: 10 } }, causalBuckets: [{ kind: 'inherited_context', tokens: 3 }] });
    expect(JSON.parse(String(task.detail_json))).not.toHaveProperty('title');

    session.tasks = [];
    writeDerivedSession(db, session, '2026-02-02T00:00:00.000Z');
    expect(rows('tasks')).toHaveLength(0);
    expect(rows('sessions')).toHaveLength(1);
  });
});

it('upgrades a version 1 database without losing records and schedules existing sessions for rebuild', () => {
  createRecordWriter(db, fakeMerge).write([request()]);
  upsertSourceFile(db, newSourceFileState({ provider: 'claude-code', absolutePath: '/x/s1.jsonl', fileKey: 's1.jsonl', sessionId: 's1', role: 'main', agentId: null }, '1'));
  db.exec('DROP TABLE pending_session_builds; PRAGMA user_version = 1');
  migrate(db);
  migrate(db);
  expect(db.prepare('SELECT * FROM pending_session_builds ORDER BY session_id').all()).toEqual([{ session_id: 's1' }]);
  expect(rows('model_requests')).toHaveLength(1);
  expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
});
