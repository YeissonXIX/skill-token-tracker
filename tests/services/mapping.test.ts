import { describe, expect, it } from 'vitest';
import type { StepOccurrence } from '@/core/domain/types';
import { emptyUsage } from '@/core/usage/token-usage';
import {
  aggregateKey,
  buildAgentRunView,
  buildStepAggregates,
  buildTimeline,
  buildUsageByAgent,
  isActive,
  requestDurationMs,
  toolCallDurationMs,
  weakestPrecision,
} from '@/services/mapping';
import type { ModelRequestView, StepView, ToolCallView } from '@/services/types';
import { usage } from '../helpers/builders';

function occurrence(partial: Partial<StepOccurrence> & { ordinal: number }): StepOccurrence {
  return {
    id: `t:${partial.ordinal}`,
    taskId: 't',
    kind: 'marked',
    stepIds: [],
    label: 'step',
    skillName: 'skill',
    precision: 'exact',
    precisionNote: null,
    possibleUnmarkedStepIds: [],
    isRepeat: false,
    isOutOfOrder: false,
    isUndeclared: false,
    startedAt: '2026-11-29T10:00:00.000Z',
    endedAt: '2026-11-29T10:00:01.000Z',
    messageIds: [],
    agentIds: [],
    requestUsage: emptyUsage(),
    causalTokens: 0,
    ...partial,
  };
}

function step(o: StepOccurrence, total: number): StepView {
  return { occurrence: o, totalTokens: total, share: 0, requests: [], agentRuns: [] };
}

function request(id: string, at: string, tokens: number, inherited = false): ModelRequestView {
  return {
    messageId: id,
    agentId: null,
    model: 'm',
    startedAt: at,
    durationMs: null,
    usage: usage(tokens, 0),
    totalTokens: tokens,
    stopReason: null,
    skillName: null,
    stepMarkers: [],
    toolCalls: [],
    isInherited: inherited,
  };
}

describe('isActive', () => {
  const now = new Date('2026-11-29T12:00:00.000Z');
  it('is active within 5 minutes', () => {
    expect(isActive('2026-11-29T11:56:00.000Z', now)).toBe(true);
    expect(isActive('2026-11-29T11:54:59.000Z', now)).toBe(false);
    expect(isActive('garbage', now)).toBe(false);
  });
});

describe('durations', () => {
  it('request duration is null without a sent time', () => {
    expect(requestDurationMs('2026-11-29T10:00:05.000Z', null)).toBeNull();
    expect(requestDurationMs('2026-11-29T10:00:05.000Z', '2026-11-29T10:00:02.000Z')).toBe(3000);
  });
  it('tool duration is result minus call', () => {
    expect(toolCallDurationMs('2026-11-29T10:00:00.000Z', '2026-11-29T10:00:01.500Z')).toBe(1500);
    expect(toolCallDurationMs('2026-11-29T10:00:00.000Z', null)).toBeNull();
  });
});

describe('step aggregates', () => {
  it('groups repeated marked steps and takes the weakest precision', () => {
    const a1 = occurrence({ ordinal: 0, stepIds: ['count'], precision: 'exact', causalTokens: 10 });
    const b = occurrence({ ordinal: 1, stepIds: ['report'], precision: 'exact', causalTokens: 5 });
    const a2 = occurrence({ ordinal: 2, stepIds: ['count'], precision: 'estimated', causalTokens: 20 });
    const rows = buildStepAggregates([step(a1, 100), step(b, 50), step(a2, 50)], 200);
    expect(rows).toHaveLength(2);
    const count = rows.find((r) => r.key === aggregateKey(a1));
    expect(count).toMatchObject({ occurrenceCount: 2, totalTokens: 150, causalTokens: 30, share: 0.75, precision: 'estimated' });
    expect(rows.reduce((s, r) => s + r.totalTokens, 0)).toBe(200);
  });

  it('groups combined steps by joined ids and non-marked kinds by kind', () => {
    const combined = occurrence({ ordinal: 0, stepIds: ['a', 'b'], label: 'A + B' });
    const setup1 = occurrence({ ordinal: 1, kind: 'setup' });
    const setup2 = occurrence({ ordinal: 2, kind: 'setup' });
    expect(aggregateKey(combined)).toContain('a+b');
    const rows = buildStepAggregates([step(combined, 10), step(setup1, 5), step(setup2, 5)], 20);
    expect(rows.map((r) => r.occurrenceCount).sort()).toEqual([1, 2]);
  });

  it('keeps inferred phases separate by label', () => {
    const x = occurrence({ ordinal: 0, kind: 'inferred', label: 'Reading files' });
    const y = occurrence({ ordinal: 1, kind: 'inferred', label: 'Writing tests' });
    expect(buildStepAggregates([step(x, 1), step(y, 1)], 2)).toHaveLength(2);
  });

  it('weakestPrecision ranks unattributed below estimated below exact', () => {
    expect(weakestPrecision([])).toBe('exact');
    expect(weakestPrecision(['exact', 'estimated'])).toBe('estimated');
    expect(weakestPrecision(['estimated', 'unattributed', 'exact'])).toBe('unattributed');
  });
});

describe('usageByAgent', () => {
  it('main thread = task - agents so rows sum exactly to the task', () => {
    const agentA = buildAgentRunView(undefined, 'a1', [request('r1', '2026-11-29T10:00:00.000Z', 300)]);
    const agentB = buildAgentRunView({ agentId: 'a2', agentType: 'Explore', description: 'look', model: 'x', depth: 1 }, 'a2', [
      request('r2', '2026-11-29T10:00:01.000Z', 100),
      request('r3', '2026-11-29T10:00:02.000Z', 50, true),
    ]);
    expect(agentB.totalTokens).toBe(100);
    expect(agentB.modelRequestCount).toBe(1);
    const task = usage(1000, 0);
    const rows = buildUsageByAgent(task, 'main-model', [agentB, agentA]);
    expect(rows.map((r) => r.agentKey)).toEqual(['main', 'a1', 'a2']);
    expect(rows[0]?.totalTokens).toBe(600);
    expect(rows.reduce((s, r) => s + r.totalTokens, 0)).toBe(1000);
  });
});

describe('timeline', () => {
  it('sorts all event kinds chronologically', () => {
    const call: ToolCallView = {
      toolUseId: 'tu1',
      name: 'Bash',
      label: null,
      at: '2026-11-29T10:00:02.000Z',
      durationMs: 1000,
      status: 'success',
      resultBytes: 10,
      spawnedAgentId: null,
    };
    const run = buildAgentRunView(undefined, 'a1', [request('ar', '2026-11-29T10:00:03.500Z', 5)]);
    const events = buildTimeline({
      requests: [{ request: request('r1', '2026-11-29T10:00:01.000Z', 10), occurrenceId: 'o' }],
      toolCalls: [{ call, resultAt: '2026-11-29T10:00:03.000Z', occurrenceId: 'o' }],
      agentRuns: [{ run, occurrenceId: 'o' }],
      compactions: [{ at: '2026-11-29T10:00:04.000Z', trigger: 'manual', preTokens: 5, postTokens: 1 }],
      interruptions: ['2026-11-29T10:00:00.500Z'],
      apiErrors: [{ at: '2026-11-29T10:00:05.000Z', message: 'boom' }],
    });
    expect(events.map((e) => e.kind)).toEqual([
      'interruption',
      'model_request',
      'tool_call',
      'tool_result',
      'subagent',
      'compaction',
      'api_error',
    ]);
  });
});
