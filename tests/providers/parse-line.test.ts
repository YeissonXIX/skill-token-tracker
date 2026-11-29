import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ModelRequestRecord, NormalizedRecord, UserTurnRecord } from '@/core/domain/types';
import { buildSession } from '@/core/session/build-session';
import { parseLine } from '@/providers/claude-code/parse-line';
import type { SourceFile } from '@/providers/types';
import { loadFixture, type LoadedFixture } from '../helpers/load-fixture';

const SKILL_RUN = 'aaaaaaaa-0000-4000-8000-000000000001';
const EDGE = 'bbbbbbbb-0000-4000-8000-000000000002';

const main: SourceFile = {
  provider: 'claude-code', absolutePath: '/x/p/s1.jsonl', fileKey: 'p/s1.jsonl', sessionId: 's1', role: 'main', agentId: null,
};
const sub: SourceFile = { ...main, fileKey: 'p/s1/subagents/agent-a9.jsonl', role: 'subagent', agentId: 'a9' };

function kinds(records: NormalizedRecord[]): string[] {
  return records.map((r) => r.kind);
}

function of<K extends NormalizedRecord['kind']>(records: NormalizedRecord[], kind: K): Array<Extract<NormalizedRecord, { kind: K }>> {
  return records.filter((r): r is Extract<NormalizedRecord, { kind: K }> => r.kind === kind);
}

describe('parseLine on the skill-run fixture', () => {
  let fx: LoadedFixture;
  beforeAll(async () => {
    fx = await loadFixture('skill-run');
  });

  it('parses every line without errors', () => {
    expect(fx.errors).toEqual([]);
  });

  it('emits one partial request per assistant line with only that block, plus tool calls', () => {
    const records = fx.records.get(SKILL_RUN) ?? [];
    const msg1 = of(records, 'model_request').filter((r) => r.messageId === 'msg_1');
    expect(msg1).toHaveLength(2);
    expect(msg1.map((r) => [r.position.line, r.toolUseIds, r.stopReason, r.narrationPreview])).toEqual([
      [4, [], null, null],
      [5, ['toolu_skill1'], 'tool_use', 'I will load the skill.'],
    ]);
    expect(msg1[0]?.usage).toEqual({ inputTokens: 2, outputTokens: 40, cacheReadTokens: 1000, cacheWrite5mTokens: 200, cacheWrite1hTokens: 300, thinkingTokens: 25 });
    expect(msg1[0]?.requestRef).toBe('req_1');
    const calls = of(records, 'tool_call').map((c) => [c.toolUseId, c.name, c.label, c.messageId]);
    expect(calls).toEqual([
      ['toolu_skill1', 'Skill', 'count-lines', 'msg_1'],
      ['toolu_b1', 'Bash', 'Count lines in src', 'msg_2'],
      ['toolu_ag1', 'Agent', 'Summarize file', 'msg_3'],
    ]);
  });

  it('extracts step markers and the skill attribution', () => {
    const requests = of(fx.records.get(SKILL_RUN) ?? [], 'model_request');
    expect(requests.find((r) => r.messageId === 'msg_2' && r.stepMarkers.length > 0)?.stepMarkers).toEqual(['count']);
    expect(requests.find((r) => r.messageId === 'msg_3')?.stepMarkers).toEqual(['report']);
    expect(requests.find((r) => r.messageId === 'msg_2')?.skillName).toBe('count-lines');
  });

  it('parses declared steps and the signature from the injected skill content', () => {
    const turns = of(fx.records.get(SKILL_RUN) ?? [], 'user_turn');
    const skill = turns.find((t) => t.turnKind === 'skill_content');
    expect(skill?.skill?.name).toBe('count-lines');
    expect(skill?.skill?.sourceToolUseId).toBe('toolu_skill1');
    expect(skill?.skill?.declaredSteps).toEqual([
      { id: 'count', name: 'Count lines in the target folder', index: 0 },
      { id: 'report', name: 'Report the total', index: 1 },
    ]);
    expect(skill?.skill?.definitionSignature).toBe(
      createHash('sha256').update('count:Count lines in the target folder\nreport:Report the total').digest('hex'),
    );
    expect(turns.filter((t) => t.turnKind === 'prompt').map((t) => [t.promptId, t.agentId, t.textPreview])).toEqual([
      ['p-1', null, 'Run the count-lines skill on the src folder'],
      [null, 'agentaaa1', 'Summarize file'],
    ]);
  });

  it('parses tool results with status, byte size and spawned agent', () => {
    const results = of(fx.records.get(SKILL_RUN) ?? [], 'tool_result');
    expect(results.map((r) => [r.toolUseId, r.status, r.resultBytes, r.spawnedAgentId])).toEqual([
      ['toolu_skill1', 'success', Buffer.byteLength('Launching skill: count-lines'), null],
      ['toolu_b1', 'success', Buffer.byteLength('120 total\n'), null],
      ['toolu_ag1', 'success', Buffer.byteLength(JSON.stringify([{ type: 'text', text: 'Summary: 120 lines' }])), 'agentaaa1'],
    ]);
  });

  it('parses request_sent, turn_duration, cost-state, titles and session metadata', () => {
    const records = fx.records.get(SKILL_RUN) ?? [];
    expect(of(records, 'request_sent').map((r) => [r.requestRef, r.model])).toEqual([
      ['req_1', 'claude-sonnet-5-5'], ['req_2', 'claude-sonnet-5-5'], ['req_3', 'claude-sonnet-5-5'], ['req_4', 'claude-sonnet-5-5'],
    ]);
    expect(of(records, 'turn_duration').map((e) => e.durationMs)).toEqual([16000]);
    const report = of(records, 'provider_report')[0];
    expect(report?.byModel['claude-sonnet-5-5']).toEqual({ inputTokens: 8, outputTokens: 150, cacheReadTokens: 6400, cacheWrite5mTokens: 350, cacheWrite1hTokens: 300, thinkingTokens: 25 });
    expect(report?.byModel['claude-haiku-5-5']?.cacheWrite5mTokens).toBe(0);
    const metas = of(records, 'session_meta');
    expect(metas.filter((m) => m.titleSource).map((m) => [m.titleSource, m.title])).toEqual([['ai', 'Count lines in src'], ['custom', 'My line counter']]);
    expect(metas.find((m) => m.cwd)).toMatchObject({ cwd: '/home/dev/project-alpha', gitBranch: 'main', cliVersion: '2.1.332', title: null });
  });

  it('reads the subagent transcript with the agent id from the source file and the sidecar', () => {
    const records = fx.records.get(SKILL_RUN) ?? [];
    const sub1 = of(records, 'model_request').find((r) => r.messageId === 'msg_sub1');
    expect(sub1).toMatchObject({ agentId: 'agentaaa1', model: 'claude-haiku-5-5' });
    expect(of(records, 'agent_run')).toEqual([{
      kind: 'agent_run', provider: 'claude-code', agentId: 'agentaaa1', sessionId: SKILL_RUN, parentToolUseId: 'toolu_ag1',
      agentType: 'general-purpose', description: 'Summarize file', model: 'claude-haiku-5-5', depth: 1,
    }]);
  });

  it('builds the expected session numbers end to end', () => {
    const session = buildSession(fx.inputs.get(SKILL_RUN) as NonNullable<ReturnType<typeof fx.inputs.get>>);
    const total = { inputTokens: 11, outputTokens: 160, cacheReadTokens: 6900, cacheWrite5mTokens: 350, cacheWrite1hTokens: 300, thinkingTokens: 25 };
    expect(session.title).toBe('My line counter');
    expect(session.titleSource).toBe('custom');
    expect(session.projectName).toBe('project-alpha');
    expect(session.gitBranch).toBe('main');
    expect(session.models).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5']);
    expect(session.usage).toEqual(total);
    expect(session.modelRequestCount).toBe(5);
    expect(session.toolCallCount).toBe(3);
    expect(session.requestsWithoutUsage).toBe(0);
    const task = session.tasks[0];
    expect(session.tasks).toHaveLength(1);
    expect(task?.usage).toEqual(total);
    expect([task?.status, task?.durationMs, task?.durationSource, task?.segmentation]).toEqual(['completed', 16000, 'reported', 'markers']);
    expect(task?.skillNames).toEqual(['count-lines']);
    expect(task?.steps.map((s) => [s.kind, s.stepIds, s.label, s.messageIds, s.agentIds])).toEqual([
      ['setup', [], 'Setup', ['msg_1'], []],
      ['marked', ['count'], 'Count lines in the target folder', ['msg_2'], []],
      ['marked', ['report'], 'Report the total', ['msg_3', 'msg_4'], ['agentaaa1']],
    ]);
    expect(task?.steps[2]?.requestUsage).toEqual({ inputTokens: 7, outputTokens: 60, cacheReadTokens: 4200, cacheWrite5mTokens: 50, cacheWrite1hTokens: 0, thinkingTokens: 0 });
    // The Agent tool result reported 999999 tokens: it is ignored.
    expect(7721).toBe(11 + 160 + 6900 + 650);
    const causal = (task?.steps.reduce((s, o) => s + o.causalTokens, 0) ?? 0) + (task?.causalBuckets.reduce((s, b) => s + b.tokens, 0) ?? 0);
    expect(causal).toBe(7721);
    expect(session.reconciliation.status).toBe('verified');
    expect(session.reconciliation.auxiliaryByModel['claude-haiku-5-5']).toMatchObject({ inputTokens: 1200, outputTokens: 40, cacheReadTokens: 0 });
    expect(session.reconciliation.auxiliaryByModel['claude-sonnet-5-5']).toMatchObject({ inputTokens: 0, outputTokens: 0 });
  });
});

describe('parseLine on the edge-case fixture', () => {
  let fx: LoadedFixture;
  beforeAll(async () => {
    fx = await loadFixture('edge-cases');
  });

  const lineRecords = (line: number): NormalizedRecord[] => {
    const all = fx.records.get(EDGE) ?? [];
    return all.filter((r) => 'position' in r && r.position.line === line);
  };

  it('classifies and sanitizes user turns', () => {
    const turn = (line: number) => of(lineRecords(line), 'user_turn')[0] as UserTurnRecord;
    expect(turn(1)).toMatchObject({ turnKind: 'prompt', promptId: 'p-1', textPreview: 'Fix the build please [pasted]' });
    expect(turn(5).turnKind).toBe('tool_result');
    expect(of(lineRecords(5), 'tool_result')[0]).toMatchObject({ status: 'interrupted', resultBytes: Buffer.byteLength('Error: interrupted') });
    expect(turn(6)).toMatchObject({ turnKind: 'interrupt', textPreview: null });
    expect(turn(7).turnKind).toBe('meta');
    expect(turn(8)).toMatchObject({ turnKind: 'slash_command', commandName: 'clear', textPreview: '/clear' });
    expect(turn(9).turnKind).toBe('local_output');
    expect(turn(10)).toMatchObject({ turnKind: 'slash_command', commandName: 'review', textPreview: '/review main branch', promptId: 'p-3' });
    expect(turn(15).turnKind).toBe('compact_summary');
  });

  it('turns synthetic and system errors into api_error events and compaction into an event', () => {
    expect(kinds(lineRecords(17))).toEqual(['api_error']);
    expect(of(lineRecords(17), 'api_error')[0]?.message).toBe('API Error: 529 overloaded');
    expect(of(lineRecords(18), 'api_error')[0]?.message).toBe('overloaded_error');
    expect(of(lineRecords(14), 'compaction')[0]).toMatchObject({ trigger: 'auto', preTokens: 150000, postTokens: 20000 });
  });

  it('returns ok:false for malformed or incomplete lines and ok:true with no records for ignored ones', () => {
    expect(fx.errors.map((e) => e.line)).toEqual([19, 21, 22, 25, 27]);
    expect(fx.errors.map((e) => e.reason)).toEqual([
      expect.stringContaining('malformed JSON'),
      'assistant record without message.id',
      'user record without uuid',
      'line is not a JSON object',
      'record without type',
    ]);
    expect(lineRecords(24)).toEqual([]);
    expect(lineRecords(26)).toEqual([]);
  });

  it('counts a request without usage as zero and sums iterations when present', () => {
    const noUsage = of(lineRecords(20), 'model_request')[0] as ModelRequestRecord;
    expect(noUsage.usage).toEqual({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, thinkingTokens: 0 });
    const iter = of(lineRecords(23), 'model_request')[0] as ModelRequestRecord;
    expect(iter.usageSource).toBe('iterations');
    expect(iter.usage).toEqual({ inputTokens: 103, outputTokens: 30, cacheReadTokens: 12, cacheWrite5mTokens: 1, cacheWrite1hTokens: 3, thinkingTokens: 6 });
    const plain = of(lineRecords(2), 'model_request')[0] as ModelRequestRecord;
    expect(plain.usageSource).toBe('top_level');
    expect(plain.usage.cacheWrite5mTokens).toBe(50);
    expect(plain.usage.cacheWrite1hTokens).toBe(0);
  });

  it('builds the session: dropped /clear, interrupt, compaction, errors', () => {
    const session = buildSession(fx.inputs.get(EDGE) as NonNullable<ReturnType<typeof fx.inputs.get>>);
    expect(session.title).toBe('Fix the build please [pasted]');
    expect(session.titleSource).toBe('prompt');
    expect(session.tasks.map((t) => [t.title, t.status, t.modelRequestCount])).toEqual([
      ['Fix the build please [pasted]', 'completed', 1],
      ['Run the tests', 'interrupted', 1],
      ['/review main branch', 'completed', 1],
      ['Now summarize everything', 'completed', 4],
    ]);
    expect(session.modelRequestCount).toBe(7);
    expect(session.usage.inputTokens).toBe(2 + 2 + 2 + 2 + 2 + 0 + 103);
    expect(session.usage.outputTokens).toBe(10 + 12 + 8 + 9 + 7 + 0 + 30);
    const last = session.tasks[3];
    expect(last?.causalBuckets.find((b) => b.kind === 'context_rebase')?.tokens).toBe(20002 + 119);
    const causal = (last?.steps.reduce((s, o) => s + o.causalTokens, 0) ?? 0) + (last?.causalBuckets.reduce((s, b) => s + b.tokens, 0) ?? 0);
    expect(causal).toBe(150011 + 20009 + 149);
    expect(session.reconciliation.status).toBe('floor');
  });
});

describe('parseLine robustness', () => {
  it('never throws, whatever the input', () => {
    const inputs = ['', '   ', 'null', '42', '"str"', '[]', '{', '{"type":1}', '{"type":"assistant"}', '{"type":"user","uuid":"u"}',
      '{"type":"assistant","message":{"id":"m"},"timestamp":"t","requestRef":5,"sessionId":7}',
      '{"type":"user","uuid":"u","timestamp":"t","message":{"content":[null,1,{"type":"tool_result"}]}}',
      '{"type":"system","subtype":"turn_duration","timestamp":"t"}',
      '{"type":"cost-state"}', '{"type":"cost-state","modelUsage":{"m":null,"n":{"inputTokens":"x"}}}',
      '{"type":"assistant","timestamp":"t","message":{"id":"m","usage":{"input_tokens":-5,"iterations":[7,null]},"content":"plain text"}}'];
    for (const line of inputs) {
      expect(() => parseLine(line, { source: main, lineNumber: 1 })).not.toThrow();
    }
  });

  it('uses the source file for the agent id and ignores subagent cost-state', () => {
    const line = JSON.stringify({ type: 'assistant', timestamp: '2026-11-29T10:00:00.000Z', sessionId: 's1', message: { id: 'm', model: 'x', content: [], usage: {} } });
    const result = parseLine(line, { source: sub, lineNumber: 3 });
    expect(result.ok && (result.records[0] as ModelRequestRecord).agentId).toBe('a9');
    expect(parseLine(JSON.stringify({ type: 'cost-state', modelUsage: { m: { inputTokens: 1 } } }), { source: sub, lineNumber: 1 })).toEqual({ ok: true, records: [] });
  });

  it('clamps negative or fractional token counts', () => {
    const line = JSON.stringify({ type: 'assistant', timestamp: 't', message: { id: 'm', model: 'x', content: [], usage: { input_tokens: -5, output_tokens: 2.9 } } });
    const result = parseLine(line, { source: main, lineNumber: 1 });
    expect(result.ok && (result.records[0] as ModelRequestRecord).usage).toMatchObject({ inputTokens: 0, outputTokens: 2 });
  });
});

describe('subagent event isolation', () => {
  it.each(['turn_duration', 'compact_boundary', 'api_error'])('does not turn subagent %s into a main-thread event', (subtype) => {
    const record = { type: 'system', subtype, timestamp: '2026-11-29T10:00:00Z', durationMs: 5000, content: 'agent failed' };
    for (const [source, extra] of [[sub, {}], [main, { isSidechain: true, agentId: 'inline-agent' }]] as const) {
      expect(parseLine(JSON.stringify({ ...record, ...extra }), { source, lineNumber: 1 })).toEqual({ ok: true, records: [] });
    }
  });

  it('does not let a synthetic subagent error mark the main task as failed', () => {
    const record = { type: 'assistant', timestamp: '2026-11-29T10:00:00Z', isApiErrorMessage: true,
      message: { id: 'error-message', model: '<synthetic>', content: [{ type: 'text', text: 'agent failed' }] } };
    expect(parseLine(JSON.stringify(record), { source: sub, lineNumber: 1 })).toEqual({ ok: true, records: [] });
  });
});
