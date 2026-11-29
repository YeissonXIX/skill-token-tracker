import { describe, expect, it } from 'vitest';
import type { SessionModel, TaskModel } from '@/core/domain/types';
import { buildSession } from '@/core/session/build-session';
import { totalProcessedTokens } from '@/core/usage/token-usage';
import { Recorder, usage } from '../helpers/builders';

/** Sum of causal tokens (occurrences + buckets) of a task. */
function causalTotal(task: TaskModel): number {
  return task.steps.reduce((s, o) => s + o.causalTokens, 0) + task.causalBuckets.reduce((s, b) => s + b.tokens, 0);
}

function bucket(task: TaskModel, kind: string): number {
  return task.causalBuckets.find((b) => b.kind === kind)?.tokens ?? 0;
}

function build(r: Recorder): SessionModel {
  return buildSession(r.input());
}

describe('token attribution', () => {
  it('step request usage plus setup and wrap-up equals the task usage exactly', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'b'])
      .request('m1', usage(1, 10, 100, 5), { tools: ['t1'] }).toolResult('t1')
      .request('m2', usage(2, 20, 200, 6, 7), { markers: ['a'], tools: ['t2'] }).toolResult('t2')
      .request('m3', usage(3, 30, 300, 8), { markers: ['b'] })
      .request('m4', usage(4, 40, 400, 9), { markers: ['end'] });
    const session = build(r);
    const task = session.tasks[0] as TaskModel;
    const total = task.steps.reduce((sum, s) => sum + totalProcessedTokens(s.requestUsage), 0);
    expect(task.steps.map((s) => s.kind)).toEqual(['setup', 'marked', 'marked', 'wrap_up']);
    expect(total).toBe(totalProcessedTokens(task.usage));
    expect(total).toBe(116 + 235 + 341 + 453);
    expect(task.usage).toEqual(usage(10, 100, 1000, 28, 7));
    expect(session.usage).toEqual(task.usage);
  });
});

describe('causal attribution', () => {
  it('charges re-read context to the occurrence that added it (identity holds exactly)', () => {
    const r = new Recorder().prompt('go')
      .request('m1', usage(0, 50, 900, 100), { markers: ['a'], tools: ['t1'] })
      .request('m2', usage(0, 30, 1150, 100), { markers: ['b'], tools: ['t2'] })
      .request('m3', usage(0, 20, 1300, 100));
    const task = build(r).tasks[0] as TaskModel;
    // ctx: 1000, 1250, 1400. Additions: m2 adds out(m1)=50 + 200 (tools of m1) -> a; m3 adds 30 + 120 -> b.
    expect(task.steps.map((s) => s.causalTokens)).toEqual([(50 + 200) * 2 + 50, (30 + 120) + 30 + 20]);
    expect(bucket(task, 'inherited_context')).toBe(3000);
    expect(bucket(task, 'prompt_and_instructions')).toBe(0);
    expect(causalTotal(task)).toBe(totalProcessedTokens(task.usage));
    expect(causalTotal(task)).toBe(3750);
  });

  it('splits nothing between parallel tool calls: the integer delta goes whole to the calling occurrence', () => {
    const r = new Recorder().prompt('go')
      .request('m1', usage(0, 10, 900, 100), { markers: ['a'], tools: ['t1', 't2', 't3'] })
      .toolResult('t1', { bytes: 1 }).toolResult('t2', { bytes: 7 }).toolResult('t3', { bytes: 90 })
      .request('m2', usage(0, 5, 1004, 100), { markers: ['b'] });
    const task = build(r).tasks[0] as TaskModel;
    // delta = 1104 - 1000 - 10 = 94, not divisible by 3: no rounding anywhere.
    expect(task.steps.map((s) => s.causalTokens)).toEqual([10 + 104, 5]);
    expect(bucket(task, 'inherited_context')).toBe(2000);
    expect(causalTotal(task)).toBe(totalProcessedTokens(task.usage));
  });

  it('charges the prompt of a later task to prompt_and_instructions and older context to inherited_context', () => {
    const r = new Recorder()
      .prompt('one').request('m1', usage(0, 50, 900, 100))
      .prompt('two').request('m2', usage(0, 40, 1200, 100));
    const [t1, t2] = build(r).tasks as [TaskModel, TaskModel];
    expect(bucket(t1, 'inherited_context')).toBe(1000);
    expect(t1.steps[0]?.causalTokens).toBe(50);
    // ctx(m2) = 1300; added = 1300 - 1000 - 50 = 250 prompt; 1000 + 50 inherited.
    expect(bucket(t2, 'inherited_context')).toBe(1050);
    expect(bucket(t2, 'prompt_and_instructions')).toBe(250);
    expect(t2.steps[0]?.causalTokens).toBe(40);
    expect(causalTotal(t1)).toBe(1050);
    expect(causalTotal(t2)).toBe(1340);
  });

  it('starts a new segment after a compaction', () => {
    const r = new Recorder().prompt('go')
      .request('m1', usage(0, 10, 900, 100), { markers: ['a'], tools: ['t1'] }).toolResult('t1')
      .compaction()
      .request('m2', usage(0, 10, 800, 100), { markers: ['b'] });
    const task = build(r).tasks[0] as TaskModel;
    expect(bucket(task, 'inherited_context')).toBe(1000);
    expect(bucket(task, 'context_rebase')).toBe(900);
    expect(task.steps.map((s) => s.causalTokens)).toEqual([10, 10]);
    expect(causalTotal(task)).toBe(1010 + 910);
  });

  it('starts a new segment when the context drops below 70% (rewind) and not at exactly 70%', () => {
    const run = (ctx2: number) => {
      const r = new Recorder().prompt('go')
        .request('m1', usage(0, 10, 900, 100), { markers: ['a'], tools: ['t1'] })
        .request('m2', usage(0, 10, ctx2, 0), { markers: ['b'] });
      return build(r).tasks[0] as TaskModel;
    };
    const rewind = run(699);
    expect(bucket(rewind, 'context_rebase')).toBe(699);
    expect(causalTotal(rewind)).toBe(1010 + 709);

    const boundary = run(700);
    expect(bucket(boundary, 'context_rebase')).toBe(0);
    // delta = 700 - 1000 - 10 = -310 stays negative on the occurrence that called the tool.
    expect(boundary.steps.map((s) => s.causalTokens)).toEqual([10 + 10 - 310, 10]);
    expect(causalTotal(boundary)).toBe(1010 + 710);
  });

  it('keeps the identity for inherited fork requests that only provide context', () => {
    const r = new Recorder().prompt('one').request('m1', usage(0, 50, 900, 100)).request('m2', usage(0, 40, 1190, 100));
    const session = buildSession(r.input({ inheritedMessageIds: ['m1'] }));
    const task = session.tasks[0] as TaskModel;
    expect(task.usage).toEqual(usage(0, 40, 1190, 100));
    expect(causalTotal(task)).toBe(1330 + 0);
  });
});

describe('subagent accounting', () => {
  function withAgent(): Recorder {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'b']);
    r.request('m1', usage(1, 10, 100), { markers: ['a'], tools: ['t_agent'], toolName: 'Agent' });
    r.request('s1', usage(3, 7, 50, 20), { agentId: 'ag1', fileKey: 'proj/sess-1/subagents/agent-ag1.jsonl', tools: ['t_nested'], toolName: 'Agent' });
    r.request('n1', usage(5, 5, 10), { agentId: 'ag2', fileKey: 'proj/sess-1/subagents/agent-ag2.jsonl' });
    r.toolResult('t_agent', { spawnedAgentId: 'ag1' });
    r.agentRun('ag1', 't_agent').agentRun('ag2', 't_nested', 2);
    r.request('m2', usage(1, 10, 120), { markers: ['b'] });
    return r;
  }

  it('counts subagent requests once, attributes them to the spawning step, including nested agents', () => {
    const session = build(withAgent());
    const task = session.tasks[0] as TaskModel;
    const [a, b] = task.steps;
    expect(a?.agentIds).toEqual(['ag1', 'ag2']);
    expect(b?.agentIds).toEqual([]);
    expect(a?.requestUsage).toEqual(usage(1 + 3 + 5, 10 + 7 + 5, 100 + 50 + 10, 20));
    expect(b?.requestUsage).toEqual(usage(1, 10, 120));
    expect(task.usage).toEqual(usage(10, 32, 280, 20));
    expect(session.usage).toEqual(task.usage);
    expect(task.modelRequestCount).toBe(4);
    expect(task.agentRunCount).toBe(2);
    expect(task.toolCallCount).toBe(2);
  });

  it('ignores the totalTokens of the Agent tool result: only subagent transcripts count', () => {
    const r = withAgent();
    const call = r.records.find((x) => x.kind === 'tool_result' && x.toolUseId === 't_agent');
    expect(call?.kind).toBe('tool_result');
    // The tool result record has no token fields at all: nothing can be summed from it.
    expect(Object.keys(call ?? {})).not.toContain('totalTokens');
    expect(build(r).usage.outputTokens).toBe(32);
  });

  it('charges subagent tokens to the causal total of the spawning occurrence', () => {
    const task = build(withAgent()).tasks[0] as TaskModel;
    expect(causalTotal(task)).toBe(totalProcessedTokens(task.usage));
    // Step a: own output 10 + re-read (10 + 10) of m1's output and tool-result delta + ag1 (80) + ag2 (20).
    expect(task.steps.map((s) => s.causalTokens)).toEqual([10 + 20 + 100, 10]);
    expect(causalTotal(task)).toBe(342);
  });

  it('links a run through the parent tool result when the run has no parent tool id', () => {
    const r = new Recorder().prompt('go')
      .request('m1', usage(1, 10, 100), { tools: ['t_agent'] })
      .request('s1', usage(3, 7, 50), { agentId: 'ag1', fileKey: 'proj/sess-1/subagents/agent-ag1.jsonl' })
      .toolResult('t_agent', { spawnedAgentId: 'ag1' });
    const task = build(r).tasks[0] as TaskModel;
    expect(task.steps[0]?.agentIds).toEqual(['ag1']);
    expect(task.usage).toEqual(usage(4, 17, 150));
  });
});

describe('context compaction', () => {
  it('records the rebase as its own causal bucket and keeps the totals exact', () => {
    const r = new Recorder().prompt('go')
      .request('m1', usage(0, 10, 9000, 1000), { tools: ['t1'] }).toolResult('t1')
      .compaction()
      .request('m2', usage(0, 10, 2000, 0));
    const session = build(r);
    const task = session.tasks[0] as TaskModel;
    expect(bucket(task, 'context_rebase')).toBe(2000);
    expect(causalTotal(task)).toBe(totalProcessedTokens(task.usage));
    expect(session.usage).toEqual(usage(0, 20, 11000, 1000));
  });
});
