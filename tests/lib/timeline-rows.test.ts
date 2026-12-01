import { describe, expect, it } from 'vitest';
import { toTimelineRows } from '@/lib/timeline-rows';
import type { AgentRunView, ModelRequestView, TimelineEvent, ToolCallView } from '@/services/types';

const at = '2026-01-01T15:07:45.000Z';
const call = (name: string, over: Partial<ToolCallView> = {}): ToolCallView => ({
  toolUseId: `t-${name}`, name, label: 'ls -la', at, durationMs: 1200, status: 'success', resultBytes: 1, spawnedAgentId: null, ...over,
});
const request = { messageId: 'm1', model: 'sonnet', durationMs: 900, stopReason: 'tool_use', stepMarkers: ['a'], toolCalls: [] } as unknown as ModelRequestView;
const run = { agentId: 'a1', agentType: 'general', description: 'Explore' } as unknown as AgentRunView;

const events: TimelineEvent[] = [
  { kind: 'model_request', at, request, stepOccurrenceId: null },
  { kind: 'tool_call', at, call: call('Bash'), stepOccurrenceId: null },
  { kind: 'tool_result', at, call: call('Bash'), stepOccurrenceId: null },
  { kind: 'subagent', at, run, stepOccurrenceId: null },
  { kind: 'tool_call', at, call: call('mcp__x__y', { durationMs: null, label: null }), stepOccurrenceId: null },
  { kind: 'interruption', at },
];

describe('toTimelineRows', () => {
  it('hides requests, results and subagents by default', () => {
    const rows = toTimelineRows(events, { showRequests: false });
    expect(rows.map((r) => r.action)).toEqual(['Bash', 'MCP', 'Interrupted']);
    expect(rows[0]).toMatchObject({ command: 'ls -la', durationMs: 1200 });
  });

  it('adds requests without tokens and subagents when asked', () => {
    const rows = toTimelineRows(events, { showRequests: true });
    expect(rows.map((r) => r.action)).toEqual(['Request', 'Bash', 'Subagent', 'MCP', 'Interrupted']);
    expect(rows[0]?.command).toBe('sonnet · tool_use · [step: a]');
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it('keeps null durations and prefixes MCP commands', () => {
    const mcp = toTimelineRows(events, { showRequests: false })[1];
    expect(mcp).toMatchObject({ command: 'x/y', durationMs: null });
  });
});

describe('timeline row titles', () => {
  const row = (label: string | null) =>
    toTimelineRows([{ kind: 'tool_call', at, call: call('Bash', { label }), stepOccurrenceId: null }], { showRequests: false })[0];

  it('uses a short label as both title and command', () => {
    expect(row('List files')).toMatchObject({ title: 'List files', command: 'List files' });
  });

  it('previews a long label in one line and keeps the full text as command', () => {
    const long = `echo ${'x'.repeat(200)}\nnext`;
    const r = row(long);
    expect(r?.title.length).toBeLessThanOrEqual(80);
    expect(r?.title).not.toContain('\n');
    expect(r?.command).toBe(long);
  });
});

describe('formatClock12', () => {
  it('formats a 12-hour clock with seconds', async () => {
    const { formatClock12 } = await import('@/lib/timeline-rows');
    expect(formatClock12(at, 'UTC')).toBe('03:07:45 PM');
    expect(formatClock12('not a date')).toBe('-');
  });
});
