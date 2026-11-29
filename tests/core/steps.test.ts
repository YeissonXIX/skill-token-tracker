import { describe, expect, it } from 'vitest';
import { buildSession } from '@/core/session/build-session';
import { Recorder, usage } from '../helpers/builders';

const U = usage(1, 10, 100, 0);

function firstTask(r: Recorder) {
  const task = buildSession(r.input()).tasks[0];
  if (!task) throw new Error('no task');
  return task;
}

const brief = (r: Recorder) =>
  firstTask(r).steps.map((s) => ({ kind: s.kind, ids: s.stepIds, messages: s.messageIds, precision: s.precision }));

describe('step markers', () => {
  it('splits a normal run into setup, marked steps and wrap-up', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'b', 'c'])
      .request('m1', U)
      .request('m2', U, { markers: ['a'] }).request('m2b', U)
      .request('m3', U, { markers: ['b'] })
      .request('m4', U, { markers: ['c'] })
      .request('m5', U, { markers: ['end'] });
    const task = firstTask(r);
    expect(task.segmentation).toBe('markers');
    expect(brief(r)).toEqual([
      { kind: 'setup', ids: [], messages: ['m1'], precision: 'exact' },
      { kind: 'marked', ids: ['a'], messages: ['m2', 'm2b'], precision: 'exact' },
      { kind: 'marked', ids: ['b'], messages: ['m3'], precision: 'exact' },
      { kind: 'marked', ids: ['c'], messages: ['m4'], precision: 'exact' },
      { kind: 'wrap_up', ids: [], messages: ['m5'], precision: 'exact' },
    ]);
    expect(task.steps.map((s) => s.label)).toEqual(['Setup', 'Step a', 'Step b', 'Step c', 'Wrap-up']);
    expect(task.steps.map((s) => s.id)).toEqual([0, 1, 2, 3, 4].map((i) => `claude-code:sess-1:0:${i}`));
    expect(task.steps.every((s) => !s.isRepeat && !s.isOutOfOrder && !s.isUndeclared)).toBe(true);
    expect(task.steps.every((s) => s.skillName === 'demo' && s.possibleUnmarkedStepIds.length === 0)).toBe(true);
    expect(task.unmarkedDeclaredStepIds).toEqual([]);
  });

  it('does not create a setup occurrence when the first request has a marker', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a']).request('m1', U, { markers: ['a'] });
    expect(firstTask(r).steps.map((s) => s.kind)).toEqual(['marked']);
  });

  it('combines several markers of one request into one occurrence without splitting tokens', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'b']).request('m1', usage(1, 10, 101), { markers: ['a', 'b'] });
    const task = firstTask(r);
    expect(task.steps).toHaveLength(1);
    expect(task.steps[0]?.stepIds).toEqual(['a', 'b']);
    expect(task.steps[0]?.label).toBe('Step a + Step b');
    expect(task.steps[0]?.requestUsage).toEqual(usage(1, 10, 101));
  });

  it('flags repeated steps', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'b'])
      .request('m1', U, { markers: ['a'] }).request('m2', U, { markers: ['b'] }).request('m3', U, { markers: ['a'] });
    expect(firstTask(r).steps.map((s) => [s.isRepeat, s.isOutOfOrder])).toEqual([[false, false], [false, false], [true, true]]);
  });

  it('flags steps executed out of declared order', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'b', 'c'])
      .request('m1', U, { markers: ['a'] }).request('m2', U, { markers: ['c'] }).request('m3', U, { markers: ['b'] });
    const task = firstTask(r);
    expect(task.steps.map((s) => s.isOutOfOrder)).toEqual([false, false, true]);
    expect(task.steps.map((s) => s.isRepeat)).toEqual([false, false, false]);
  });

  it('keeps undeclared markers as exact steps', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a']).request('m1', U, { markers: ['zzz'] });
    const step = firstTask(r).steps[0];
    expect([step?.kind, step?.isUndeclared, step?.label, step?.precision]).toEqual(['marked', true, 'zzz', 'exact']);
  });

  it('never reports a missing marker as not executed: it is estimated with possible unmarked steps', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'b', 'c', 'd'])
      .request('m1', U, { markers: ['a'] }).request('m2', U, { markers: ['c'] }).request('m3', U, { markers: ['end'] });
    const task = firstTask(r);
    const [a, c, end] = task.steps;
    expect(a?.possibleUnmarkedStepIds).toEqual(['b']);
    expect(a?.precision).toBe('estimated');
    expect(a?.precisionNote).toContain('may have run');
    expect(c?.possibleUnmarkedStepIds).toEqual(['d']);
    expect(c?.precision).toBe('estimated');
    expect(end?.precision).toBe('exact');
    expect(task.unmarkedDeclaredStepIds).toEqual([{ skillName: 'demo', stepId: 'b' }, { skillName: 'demo', stepId: 'd' }]);
  });

  it('assigns unmarked steps declared before the first marker to setup', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'b', 'c'])
      .request('m1', U).request('m2', U, { markers: ['b'] });
    const [setup, b] = firstTask(r).steps;
    expect(setup?.kind).toBe('setup');
    expect(setup?.possibleUnmarkedStepIds).toEqual(['a']);
    expect(setup?.precision).toBe('estimated');
    expect(b?.possibleUnmarkedStepIds).toEqual(['c']);
  });

  it('keeps one linear partition with nested skills and their own definitions', () => {
    const r = new Recorder().prompt('go').skillContent('outer', ['o1', 'o2'])
      .request('m1', U, { markers: ['o1'], skillName: 'outer' })
      .skillContent('inner', ['i1'])
      .request('m2', U, { markers: ['i1'], skillName: 'inner' }).request('m2b', U, { skillName: 'inner' })
      .request('m3', U, { markers: ['o2'], skillName: 'outer' });
    const task = firstTask(r);
    expect(task.steps.map((s) => [s.skillName, s.stepIds, s.messageIds, s.precision, s.isUndeclared])).toEqual([
      ['outer', ['o1'], ['m1'], 'exact', false],
      ['inner', ['i1'], ['m2', 'm2b'], 'exact', false],
      ['outer', ['o2'], ['m3'], 'exact', false],
    ]);
    expect(task.skillNames).toEqual(['outer', 'inner']);
  });

  it('treats [step: end] alone as wrap-up even without declared steps', () => {
    const r = new Recorder().prompt('go').request('m1', U, { markers: ['x'] }).request('m2', U, { markers: ['end'] }).request('m3', U);
    const task = firstTask(r);
    expect(task.steps.map((s) => [s.kind, s.messageIds])).toEqual([['marked', ['m1']], ['wrap_up', ['m2', 'm3']]]);
    expect(task.steps[0]?.isUndeclared).toBe(false);
  });
});

describe('historical runs', () => {
  it('infers occurrences from narration (estimated) and leaves earlier requests unsegmented', () => {
    const r = new Recorder().prompt('go')
      .request('m1', U)
      .request('m2', U, { narration: 'Reading files', tools: ['t1'] })
      .request('m3', U)
      .request('m4', U, { narration: 'Editing', tools: ['t2'] })
      .request('m5', U, { narration: 'Narration without tools' });
    const task = firstTask(r);
    expect(task.segmentation).toBe('inferred');
    expect(task.steps.map((s) => [s.kind, s.label, s.messageIds, s.precision])).toEqual([
      ['unsegmented', 'Unsegmented', ['m1'], 'unattributed'],
      ['inferred', 'Reading files', ['m2', 'm3'], 'estimated'],
      ['inferred', 'Editing', ['m4', 'm5'], 'estimated'],
    ]);
  });

  it('keeps a task without markers or narration as one unattributed group', () => {
    const r = new Recorder().prompt('go').request('m1', U).request('m2', U, { tools: ['t1'] }).request('m3', U);
    const task = firstTask(r);
    expect(task.segmentation).toBe('none');
    expect(task.steps).toHaveLength(1);
    expect(task.steps[0]?.kind).toBe('unsegmented');
    expect(task.steps[0]?.precision).toBe('unattributed');
    expect(task.steps[0]?.messageIds).toEqual(['m1', 'm2', 'm3']);
  });
});

describe('reserved end and empty definitions', () => {
  it('a definition without declared steps behaves as no definition and never flags markers undeclared', () => {
    const r = new Recorder().prompt('go').skillContent('demo', []).request('m1', U, { markers: ['x'] });
    const task = firstTask(r);
    expect(task.steps[0]?.isUndeclared).toBe(false);
    expect(task.skillDefinitions).toEqual([]);
    expect(task.unmarkedDeclaredStepIds).toEqual([]);
  });

  it('never lists end as a declared or unmarked step', () => {
    const r = new Recorder().prompt('go').skillContent('demo', ['a', 'end']).request('m1', U, { markers: ['a'] });
    const task = firstTask(r);
    expect(task.unmarkedDeclaredStepIds).toEqual([]);
    expect(task.skillDefinitions[0]?.declaredSteps.map((s) => s.id)).toEqual(['a']);
  });
});

describe('skill-scoped step identities', () => {
  it('does not hide an unmarked step because another skill used the same marker', () => {
    const r = new Recorder().prompt('go').skillContent('outer', ['a', 'b'])
      .request('m1', U, { markers: ['a'], skillName: 'outer' })
      .skillContent('inner', ['a', 'b'])
      .request('m2', U, { markers: ['b'], skillName: 'inner' });
    const task = firstTask(r);
    expect(task.unmarkedDeclaredStepIds).toEqual([
      { skillName: 'outer', stepId: 'b' }, { skillName: 'inner', stepId: 'a' },
    ]);
    expect(task.steps[0]?.possibleUnmarkedStepIds).toEqual(['b']);
    expect(task.steps[0]?.precision).toBe('estimated');
  });

  it('does not use a different skill definition to label an explicitly attributed request', () => {
    const r = new Recorder().prompt('go').skillContent('outer', ['a'])
      .request('m1', U, { markers: ['a'], skillName: 'unloaded' });
    const step = firstTask(r).steps[0];
    expect(step?.skillName).toBe('unloaded');
    expect(step?.label).toBe('a');
    expect(step?.isUndeclared).toBe(false);
  });
});
