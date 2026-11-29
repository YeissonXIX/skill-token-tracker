import { describe, expect, it } from 'vitest';
import type { SessionEventRecord, UserTurnRecord } from '@/core/domain/types';
import {
  mergeSessionMeta,
  modelRequestToParams,
  rowToModelRequest,
  rowToSessionEvent,
  rowToToolCall,
  rowToToolResult,
  rowToUserTurn,
  sessionEventToParams,
  toolCallToParams,
  toolResultToParams,
  userTurnToParams,
  type Row,
  type SessionMetaRow,
} from '@/persistence/mappers';
import { request, usage } from '../helpers/fakes';

/** A row is what node:sqlite returns: params with the same column names. */
function asRow(params: Record<string, unknown>): Row {
  return params as Row;
}

describe('row mappers', () => {
  it('round-trips a model request', () => {
    const record = request({
      requestId: 'req_1',
      requestRef: 'ref',
      agentId: 'a1',
      usage: usage({ inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWrite5mTokens: 4, cacheWrite1hTokens: 5, thinkingTokens: 1 }),
      usageSource: 'iterations',
      stopReason: 'end_turn',
      skillName: 'demo',
      stepMarkers: ['a', 'end'],
      narrationPreview: 'hello',
      toolUseIds: ['t1', 't2'],
    });
    expect(rowToModelRequest(asRow(modelRequestToParams(record)))).toEqual(record);
  });

  it('round-trips a user turn with and without a skill', () => {
    const base: UserTurnRecord = {
      kind: 'user_turn',
      provider: 'claude-code',
      uuid: 'u1',
      sessionId: 's1',
      promptId: null,
      agentId: null,
      at: '2026-01-01T00:00:00.000Z',
      position: { fileKey: 'f', line: 3 },
      turnKind: 'prompt',
      textPreview: 'do it',
      commandName: null,
      skill: null,
    };
    expect(rowToUserTurn(asRow(userTurnToParams(base)))).toEqual(base);
    const withSkill: UserTurnRecord = {
      ...base,
      uuid: 'u2',
      turnKind: 'skill_content',
      skill: {
        name: 'demo',
        sourceToolUseId: 't1',
        declaredSteps: [{ id: 'a', name: 'Step A', index: 0 }],
        definitionSignature: 'abc',
      },
    };
    expect(rowToUserTurn(asRow(userTurnToParams(withSkill)))).toEqual(withSkill);
  });

  it('maps tool call and result onto one row shape', () => {
    const call = {
      kind: 'tool_call' as const,
      provider: 'claude-code' as const,
      toolUseId: 't1',
      messageId: 'm1',
      sessionId: 's1',
      agentId: null,
      name: 'Bash',
      label: 'ls',
      at: '2026-01-01T00:00:00.000Z',
    };
    expect(rowToToolCall(asRow(toolCallToParams(call)))).toEqual(call);
    const result = {
      kind: 'tool_result' as const,
      provider: 'claude-code' as const,
      toolUseId: 't1',
      sessionId: 's1',
      agentId: null,
      at: '2026-01-01T00:00:05.000Z',
      position: { fileKey: 'f', line: 9 },
      status: 'success' as const,
      resultBytes: 42,
      spawnedAgentId: 'a9',
    };
    const row = { ...toolResultToParams(result), req_file_key: 'f', req_line: 9 };
    expect(rowToToolResult(asRow(row))).toEqual(result);
    expect(rowToToolResult(asRow({ ...row, result_at: null }))).toBeNull();
  });

  it('round-trips every session event kind', () => {
    const base = { provider: 'claude-code' as const, sessionId: 's1', at: '2026-01-01T00:00:00.000Z', position: { fileKey: 'f', line: 1 } };
    const events: SessionEventRecord[] = [
      { kind: 'turn_duration', ...base, durationMs: 1234 },
      { kind: 'compaction', ...base, trigger: 'auto', preTokens: 10, postTokens: null },
      { kind: 'api_error', ...base, message: null },
    ];
    for (const event of events) expect(rowToSessionEvent(asRow(sessionEventToParams(event)))).toEqual(event);
  });
});

describe('mergeSessionMeta', () => {
  const record = (line: number, fields: Partial<SessionMetaRow>) => ({
    kind: 'session_meta' as const,
    provider: 'claude-code' as const,
    sessionId: 's1',
    position: { fileKey: 'f', line },
    title: null,
    titleSource: null,
    cwd: null,
    gitBranch: null,
    cliVersion: null,
    ...fields,
  });

  it('keeps the latest non-null value per field by line, in any arrival order', () => {
    const a = record(1, { cwd: '/a', gitBranch: 'main' });
    const b = record(5, { gitBranch: 'dev', title: 'Hi', titleSource: 'ai' });
    const forward = mergeSessionMeta(mergeSessionMeta(null, a), b);
    const backward = mergeSessionMeta(mergeSessionMeta(null, b), a);
    const expected = { title: 'Hi', titleSource: 'ai', cwd: '/a', gitBranch: 'dev', cliVersion: null, updatedLine: 5 };
    expect(forward).toEqual(expected);
    expect(backward).toEqual(expected);
  });

  it('is idempotent', () => {
    const a = record(3, { cwd: '/a' });
    const once = mergeSessionMeta(null, a);
    expect(mergeSessionMeta(once, a)).toEqual(once);
  });
});
