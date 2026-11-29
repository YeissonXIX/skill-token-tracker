import { describe, expect, it } from 'vitest';
import { buildSession } from '@/core/session/build-session';
import { Recorder, usage } from '../helpers/builders';

const U = usage(1, 10, 100, 0);

describe('session segmentation', () => {
  it('uses custom title over ai title over the first prompt', () => {
    const base = () => new Recorder().prompt('Fix the build').request('m1', U);
    const prompt = buildSession(base().input());
    expect(prompt.title).toBe('Fix the build');
    expect(prompt.titleSource).toBe('prompt');

    const ai = buildSession(base().meta({ title: 'AI title', source: 'ai' }).input());
    expect([ai.title, ai.titleSource]).toEqual(['AI title', 'ai']);

    const custom = buildSession(
      base().meta({ title: 'AI title', source: 'ai' }).meta({ title: 'Custom', source: 'custom' }).meta({ title: 'Newer AI', source: 'ai' }).input(),
    );
    expect([custom.title, custom.titleSource]).toEqual(['Custom', 'custom']);

    const none = buildSession(new Recorder('abcdef123456').request('m1', U).input());
    expect([none.title, none.titleSource]).toEqual(['Session abcdef12', 'fallback']);
  });

  it('keeps the latest metadata and derives the project name from cwd', () => {
    const r = new Recorder().prompt('go').request('m1', U)
      .meta({ cwd: '/home/dev/project-alpha', gitBranch: 'main', cliVersion: '2.1.331' })
      .meta({ gitBranch: 'feature/x', cliVersion: '2.1.332' });
    const session = buildSession(r.input());
    expect(session.projectPath).toBe('/home/dev/project-alpha');
    expect(session.projectName).toBe('project-alpha');
    expect(session.gitBranch).toBe('feature/x');
    expect(session.cliVersion).toBe('2.1.332');
  });

  it('lists models in order of first use and sums tokens across them', () => {
    const r = new Recorder().prompt('go')
      .request('m1', usage(1, 10, 100), { model: 'model-a', tools: ['t1'] })
      .toolResult('t1')
      .request('m2', usage(2, 20, 200), { model: 'model-b' })
      .request('m3', usage(4, 40, 400), { model: 'model-a' });
    const session = buildSession(r.input());
    expect(session.models).toEqual(['model-a', 'model-b']);
    expect(session.usage).toEqual(usage(7, 70, 700));
    expect(session.tasks[0]?.usageByModel).toEqual({ 'model-a': usage(5, 50, 500), 'model-b': usage(2, 20, 200) });
    expect(session.key).toBe('claude-code:sess-1');
  });
});

describe('task segmentation', () => {
  it('opens tasks on prompts and slash commands, drops slash commands without requests', () => {
    const r = new Recorder()
      .prompt('first').request('m1', U).duration(5000)
      .slash('clear')
      .slash('review', 'main').request('m2', U, { tools: ['t1'] })
      .prompt('third').request('m3', U);
    const session = buildSession(r.input());
    expect(session.tasks.map((t) => [t.ordinal, t.kind, t.title, t.id])).toEqual([
      [0, 'prompt', 'first', 'claude-code:sess-1:0'],
      [1, 'slash_command', '/review main', 'claude-code:sess-1:1'],
      [2, 'prompt', 'third', 'claude-code:sess-1:2'],
    ]);
    expect(session.tasks.map((t) => t.promptId)).toEqual(['p-1', 'p-3', 'p-4']);
  });

  it('assigns subagent-free main records to the latest task and ignores records before the first task', () => {
    const r = new Recorder().request('m0', usage(1, 1, 1)).prompt('a').request('m1', U).prompt('b').request('m2', U).request('m3', U);
    const session = buildSession(r.input());
    expect(session.tasks.map((t) => t.modelRequestCount)).toEqual([1, 2]);
    expect(session.modelRequestCount).toBe(4);
    expect(session.usage).toEqual(usage(1 + 1 + 1 + 1, 1 + 30, 1 + 300));
  });

  it('derives status', () => {
    const completed = buildSession(new Recorder().prompt('a').request('m1', U).input());
    expect(completed.tasks[0]?.status).toBe('completed');

    const interrupted = buildSession(new Recorder().prompt('a').request('m1', U, { tools: ['t'] }).turn('interrupt').input());
    expect(interrupted.tasks[0]?.status).toBe('interrupted');

    const failed = buildSession(new Recorder().prompt('a').request('m1', U, { tools: ['t'] }).apiError().input());
    expect(failed.tasks[0]?.status).toBe('error');

    const recovered = buildSession(new Recorder().prompt('a').apiError().request('m1', U).input());
    expect(recovered.tasks[0]?.status).toBe('completed');

    const running = new Recorder().prompt('a').request('m1', U, { tools: ['t'] });
    expect(buildSession(running.input({ now: '2026-11-29T10:03:00.000Z' })).tasks[0]?.status).toBe('in_progress');
    expect(buildSession(running.input({ now: '2026-11-29T10:30:00.000Z' })).tasks[0]?.status).toBe('unknown');

    const notLast = new Recorder().prompt('a').request('m1', U, { tools: ['t'] }).prompt('b').request('m2', U);
    expect(buildSession(notLast.input({ now: '2026-11-29T10:00:06.000Z' })).tasks.map((t) => t.status)).toEqual(['unknown', 'completed']);
  });

  it('uses reported turn durations, else the span of the task records', () => {
    const reported = new Recorder().prompt('a').request('m1', U).duration(5000).duration(2500);
    const task = buildSession(reported.input()).tasks[0];
    expect([task?.durationMs, task?.durationSource]).toEqual([7500, 'reported']);

    const derived = new Recorder().prompt('a').request('m1', U).advance(3).toolResult('t1');
    const t2 = buildSession(derived.input()).tasks[0];
    // prompt at +1s, request at +2s, tool result at +6s
    expect([t2?.durationMs, t2?.durationSource]).toEqual([5000, 'derived']);
    expect(t2?.endedAt).toBe('2026-11-29T10:00:06.000Z');
  });

  it('reports skills used from request attribution and loaded skill content', () => {
    const r = new Recorder().prompt('go').skillContent('create-pr', ['a']).request('m1', U, { skillName: 'create-pr' }).request('m2', U, { skillName: 'other' });
    expect(buildSession(r.input()).tasks[0]?.skillNames).toEqual(['create-pr', 'other']);
  });

  it('counts requests that were sent without a response', () => {
    const r = new Recorder().prompt('go').request('m1', U, { requestRef: 'req_1' });
    r.records.push(
      { kind: 'request_sent', provider: 'claude-code', requestRef: 'req_1', sessionId: 'sess-1', agentId: null, at: r.at(), model: null },
      { kind: 'request_sent', provider: 'claude-code', requestRef: 'req_2', sessionId: 'sess-1', agentId: null, at: r.at(), model: null },
    );
    expect(buildSession(r.input()).requestsWithoutUsage).toBe(1);
  });
});

describe('incomplete records', () => {
  it('builds an empty session without throwing', () => {
    const session = buildSession(new Recorder().input());
    expect(session.tasks).toEqual([]);
    expect(session.modelRequestCount).toBe(0);
    expect(session.reconciliation.status).toBe('floor');
    expect(session.firstActivityAt).toBe('2026-11-29T13:00:00.000Z');
  });

  it('tolerates requests without usage and tasks without requests', () => {
    const r = new Recorder().prompt('a').request('m1', usage(0, 0, 0)).prompt('b');
    const session = buildSession(r.input());
    expect(session.usage).toEqual(usage(0, 0, 0));
    expect(session.tasks.map((t) => t.modelRequestCount)).toEqual([1, 0]);
    expect(session.tasks[1]?.steps).toEqual([]);
    expect(session.tasks[1]?.segmentation).toBe('none');
  });

  it('keeps subagent usage outside any task when the agent cannot be linked', () => {
    const r = new Recorder().prompt('a').request('m1', U).request('s1', usage(5, 5, 5), { agentId: 'orphan' });
    const session = buildSession(r.input());
    expect(session.usage).toEqual(usage(6, 15, 105));
    expect(session.tasks[0]?.usage).toEqual(U);
  });
});
