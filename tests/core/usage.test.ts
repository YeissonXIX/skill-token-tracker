import { describe, expect, it } from 'vitest';
import type { ModelRequestRecord } from '@/core/domain/types';
import { buildSession } from '@/core/session/build-session';
import { mergeModelRequest } from '@/core/usage/merge-request';
import { addUsage, cacheWriteTokens, contextTokens, emptyUsage, totalProcessedTokens } from '@/core/usage/token-usage';
import { Recorder, usage } from '../helpers/builders';

describe('token aggregation', () => {
  const a = usage(10, 20, 30, 40, 50, 5);

  it('adds every category and keeps thinking out of the total', () => {
    const sum = addUsage(a, usage(1, 2, 3, 4, 5, 6));
    expect(sum).toEqual(usage(11, 22, 33, 44, 55, 11));
    expect(totalProcessedTokens(sum)).toBe(11 + 22 + 33 + 44 + 55);
  });

  it('derives context and cache write tokens', () => {
    expect(cacheWriteTokens(a)).toBe(90);
    expect(contextTokens(a)).toBe(10 + 30 + 90);
    expect(totalProcessedTokens(a)).toBe(10 + 20 + 30 + 90);
  });

  it('starts from zero', () => {
    expect(totalProcessedTokens(emptyUsage())).toBe(0);
    expect(addUsage(emptyUsage(), a)).toEqual(a);
  });
});

function partial(overrides: Partial<ModelRequestRecord>): ModelRequestRecord {
  const base: ModelRequestRecord = {
    kind: 'model_request', provider: 'claude-code', messageId: 'msg_1', requestId: null, sessionId: 's', agentId: null,
    startedAt: '2026-11-29T10:00:01.000Z', endedAt: '2026-11-29T10:00:01.000Z', requestRef: null,
    position: { fileKey: 'f.jsonl', line: 1 }, model: 'm', usage: usage(2, 5, 100, 10), usageSource: 'top_level',
    stopReason: null, skillName: null, stepMarkers: [], narrationPreview: null, toolUseIds: [],
  };
  return { ...base, ...overrides };
}

describe('request deduplication', () => {
  const first = partial({ stepMarkers: ['a'], toolUseIds: ['t1'] });
  const second = partial({
    position: { fileKey: 'f.jsonl', line: 2 }, startedAt: '2026-11-29T10:00:02.000Z', endedAt: '2026-11-29T10:00:02.000Z',
    usage: usage(2, 40, 100, 10), stepMarkers: ['b'], toolUseIds: ['t2'], narrationPreview: 'Reading', stopReason: 'tool_use',
    requestRef: 'req_1', skillName: 'demo',
  });

  it('merges partial records: max usage, ordered unions, first start, last end', () => {
    const merged = mergeModelRequest(first, second);
    expect(merged.usage).toEqual(usage(2, 40, 100, 10));
    expect(merged.stepMarkers).toEqual(['a', 'b']);
    expect(merged.toolUseIds).toEqual(['t1', 't2']);
    expect(merged.startedAt).toBe(first.startedAt);
    expect(merged.endedAt).toBe(second.endedAt);
    expect(merged.position.line).toBe(1);
    expect(merged.narrationPreview).toBe('Reading');
    expect(merged.stopReason).toBe('tool_use');
    expect(merged.requestRef).toBe('req_1');
    expect(merged.skillName).toBe('demo');
  });

  it('is idempotent', () => {
    const merged = mergeModelRequest(first, second);
    expect(mergeModelRequest(merged, merged)).toEqual(merged);
    expect(mergeModelRequest(merged, second)).toEqual(merged);
    expect(mergeModelRequest(merged, first)).toEqual(merged);
    expect(mergeModelRequest(first, first)).toEqual(first);
  });

  it('keeps file order when the later record is merged first', () => {
    const merged = mergeModelRequest(second, first);
    expect(merged.stepMarkers).toEqual(['a', 'b']);
    expect(merged.toolUseIds).toEqual(['t1', 't2']);
    expect(merged.position.line).toBe(1);
  });

  it('counts split records once and keeps tool calls of every block', () => {
    const r = new Recorder();
    r.prompt('go');
    r.request('m1', usage(2, 5, 100, 10), { tools: ['t1'], markers: ['a'], stop: null });
    r.request('m1', usage(2, 40, 100, 10), { tools: ['t2'], narration: 'hello', stop: 'tool_use' });
    r.request('m1', usage(2, 40, 100, 10), { tools: ['t2'], stop: 'tool_use' });
    const session = buildSession(r.input());
    expect(session.modelRequestCount).toBe(1);
    expect(session.toolCallCount).toBe(2);
    expect(session.usage).toEqual(usage(2, 40, 100, 10));
    expect(session.tasks[0]?.usage).toEqual(usage(2, 40, 100, 10));
    expect(session.tasks[0]?.steps.map((s) => s.stepIds)).toEqual([['a']]);
  });
});
