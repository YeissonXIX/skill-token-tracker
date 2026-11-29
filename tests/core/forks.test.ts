import { describe, expect, it } from 'vitest';
import type { ForkResolutionInput } from '@/core/domain/types';
import { buildSession } from '@/core/session/build-session';
import { resolveForks } from '@/core/session/forks';
import { Recorder, usage } from '../helpers/builders';

function session(
  sessionId: string,
  requests: Array<[string, number]>,
  reportLines: number[],
  fileBirthtimeMs: number | null = null,
): ForkResolutionInput {
  return { sessionId, fileBirthtimeMs, requests: requests.map(([messageId, line]) => ({ messageId, line })), reportLines };
}

describe('forks', () => {
  it('detects the parent by the report between its first shared and first non-shared request', () => {
    // Experiment shape: the fork copies both parent requests and adds one; its first report comes after its own request.
    const parent = session('parent', [['m1', 2], ['m2', 5]], [3, 6]);
    const fork = session('fork', [['m1', 2], ['m2', 4], ['m3', 6]], [7]);
    for (const inputs of [[parent, fork], [fork, parent]]) {
      expect(resolveForks(inputs)).toEqual([
        { parentSessionId: 'parent', childSessionId: 'fork', inheritedMessageIds: ['m1', 'm2'], parentReportAtBranchLine: 6 },
      ]);
    }
  });

  it('uses the last parent report before its first non-shared request', () => {
    const parent = session('parent', [['m1', 2], ['m2', 5], ['m9', 8]], [3, 6, 10]);
    const fork = session('fork', [['m1', 2], ['m2', 4], ['m3', 6]], [7]);
    expect(resolveForks([parent, fork])[0]?.parentReportAtBranchLine).toBe(6);
  });

  it('falls back to file birth time, then to the smaller session id, when no report decides', () => {
    const reportless = (id: string, birth: number | null) => session(id, [['m1', 2], [`own-${id}`, 4]], [], birth);
    const byBirth = resolveForks([reportless('aaa', 2000), reportless('zzz', 1000)]);
    expect(byBirth[0]).toMatchObject({ parentSessionId: 'zzz', childSessionId: 'aaa', parentReportAtBranchLine: null });

    const byId = resolveForks([reportless('bbb', null), reportless('aaa', null)]);
    expect(byId[0]).toMatchObject({ parentSessionId: 'aaa', childSessionId: 'bbb', inheritedMessageIds: ['m1'] });
  });

  it('returns no relation for unrelated sessions', () => {
    expect(resolveForks([session('a', [['m1', 1]], []), session('b', [['m2', 1]], [])])).toEqual([]);
  });

  it('resolves chains pairwise: a fork of a fork inherits from its nearest parent', () => {
    const a = session('a', [['m1', 2], ['m2', 4]], [3, 5]);
    const b = session('b', [['m1', 2], ['m2', 4], ['b1', 6], ['b2', 8]], [7, 9]);
    const c = session('c', [['m1', 2], ['m2', 4], ['b1', 6], ['c1', 8]], [10]);
    expect(resolveForks([a, b, c])).toEqual([
      { parentSessionId: 'a', childSessionId: 'b', inheritedMessageIds: ['m1', 'm2'], parentReportAtBranchLine: 5 },
      { parentSessionId: 'b', childSessionId: 'c', inheritedMessageIds: ['m1', 'm2', 'b1'], parentReportAtBranchLine: 7 },
    ]);
  });

  it('does not relate two forks of the same parent', () => {
    const a = session('a', [['m1', 2], ['m2', 4], ['m3', 6]], [3, 5, 7]);
    const b = session('b', [['m1', 2], ['m2', 4], ['b1', 6]], [8]);
    const c = session('c', [['m1', 2], ['c1', 4]], []);
    expect(resolveForks([a, b, c])).toEqual([
      { parentSessionId: 'a', childSessionId: 'b', inheritedMessageIds: ['m1', 'm2'], parentReportAtBranchLine: 5 },
      { parentSessionId: 'a', childSessionId: 'c', inheritedMessageIds: ['m1'], parentReportAtBranchLine: 3 },
    ]);
  });

  it('excludes inherited messages from every total of the fork but keeps them in the task list', () => {
    const r = new Recorder('fork')
      .prompt('one').request('m1', usage(2, 26, 21771, 18372))
      .prompt('two').request('m2', usage(2, 3, 40143, 62))
      .prompt('three').request('m3', usage(2, 3, 40205, 352))
      .report({ 'model-a': usage(1179, 45, 102119, 18786) });
    const built = buildSession(r.input({
      inheritedMessageIds: ['m1', 'm2'],
      forkParent: { sessionId: 'parent', reportAtBranch: { 'model-a': usage(1177, 42, 61914, 18434) } },
    }));
    expect(built.forkedFromSessionId).toBe('parent');
    expect(built.inheritedMessageCount).toBe(2);
    expect(built.modelRequestCount).toBe(1);
    expect(built.usage).toEqual(usage(2, 3, 40205, 352));
    // Tasks made only of inherited requests belong to the parent and are dropped.
    expect(built.tasks.map((t) => [t.title, t.modelRequestCount])).toEqual([['three', 1]]);
    expect(built.tasks[0]?.usage).toEqual(usage(2, 3, 40205, 352));
    expect(built.reconciliation.status).toBe('fork_adjusted');
    expect(built.reconciliation.reportedByModel).toEqual({ 'model-a': usage(2, 3, 40205, 352) });
    expect(built.reconciliation.auxiliaryByModel['model-a']).toEqual(usage(0, 0, 0));
  });
});
