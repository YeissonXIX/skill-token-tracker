import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '@/persistence/db';
import { getSessionDetail, getSessionsSummary, listSessions, getFilterOptions } from '@/services/sessions';
import { getTaskDetail, resolveTaskId } from '@/services/tasks';

const reconciliation = JSON.stringify({
  status: 'floor',
  transcriptByModel: {},
  reportedByModel: null,
  auxiliaryByModel: {},
  note: null,
});

function insertSession(
  db: ReturnType<typeof openDatabase>,
  id: string,
  opts: { title: string; project: string; last: string; tokens: number; aux?: number; models?: string[] },
): void {
  db.prepare(
    `INSERT INTO sessions (session_key, provider, session_id, title, title_source, project_name, first_activity_at,
      last_activity_at, duration_ms, models_json, primary_model, task_count, model_request_count, tool_call_count,
      requests_without_usage, input_tokens, output_tokens, cache_read_tokens, cache_write_5m_tokens, cache_write_1h_tokens,
      thinking_tokens, total_tokens, auxiliary_tokens, reconciliation_status, reconciliation_json, built_at)
     VALUES (:k, 'claude-code', :id, :title, 'custom', :project, :first, :last, 1000, :models, 'm', 1, 2, 3, 0,
      :tokens, 0, 0, 0, 0, 0, :tokens, :aux, 'floor', :rec, 'now')`,
  ).run({
    k: `claude-code:${id}`,
    id,
    title: opts.title,
    project: opts.project,
    first: opts.last,
    last: opts.last,
    models: JSON.stringify(opts.models ?? ['m']),
    tokens: opts.tokens,
    aux: opts.aux ?? 0,
    rec: reconciliation,
  });
}

const dbs: Array<ReturnType<typeof openDatabase>> = [];
function makeDb(): ReturnType<typeof openDatabase> {
  const db = openDatabase(':memory:');
  dbs.push(db);
  insertSession(db, 'aaa111', { title: 'Alpha work', project: 'proj-a', last: '2026-11-29T10:00:00.000Z', tokens: 500, aux: 50, models: ['opus', 'haiku'] });
  insertSession(db, 'bbb222', { title: 'Beta', project: 'proj-b', last: '2026-11-28T10:00:00.000Z', tokens: 900, models: ['sonnet'] });
  insertSession(db, 'ccc333', { title: 'Gamma 100%', project: 'proj-a', last: '2026-11-27T10:00:00.000Z', tokens: 100, models: ['sonnet'] });
  return db;
}

afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
});

describe('listSessions / summary', () => {
  const now = new Date('2026-11-29T10:02:00.000Z');

  it('sorts by recent activity and flags active sessions', () => {
    const page = listSessions({ page: 1, pageSize: 25, sort: 'recent_activity' }, makeDb(), now);
    expect(page.items.map((s) => s.title)).toEqual(['Alpha work', 'Beta', 'Gamma 100%']);
    expect(page.items[0]?.isActive).toBe(true);
    expect(page.items[1]?.isActive).toBe(false);
    expect(page.totalItems).toBe(3);
  });

  it('sorts by total tokens and paginates', () => {
    const db = makeDb();
    const p1 = listSessions({ page: 1, pageSize: 2, sort: 'total_tokens' }, db, now);
    expect(p1.items.map((s) => s.totalTokens)).toEqual([900, 500]);
    const p2 = listSessions({ page: 2, pageSize: 2, sort: 'total_tokens' }, db, now);
    expect(p2.items.map((s) => s.totalTokens)).toEqual([100]);
    expect(p2.totalItems).toBe(3);
  });

  it('filters by search (escaping LIKE wildcards), project, model and dates', () => {
    const db = makeDb();
    const q = (extra: object) => listSessions({ page: 1, pageSize: 25, sort: 'recent_activity', ...extra }, db, now).items.map((s) => s.title);
    expect(q({ search: 'alpha' })).toEqual(['Alpha work']);
    expect(q({ search: '100%' })).toEqual(['Gamma 100%']);
    expect(q({ search: '%' })).toEqual(['Gamma 100%']);
    expect(q({ search: 'bbb' })).toEqual(['Beta']);
    expect(q({ project: 'proj-a' })).toEqual(['Alpha work', 'Gamma 100%']);
    expect(q({ model: 'haiku' })).toEqual(['Alpha work']);
    expect(q({ from: '2026-11-28T00:00:00.000Z', to: '2026-11-28T23:59:59.999Z' })).toEqual(['Beta']);
  });

  it('summarizes the filtered set', () => {
    const db = makeDb();
    expect(getSessionsSummary({}, db)).toEqual({ totalSessions: 3, totalTasks: 3, totalTokens: 1500, totalAuxiliaryTokens: 50, totalDurationMs: 3000 });
    expect(getSessionsSummary({ project: 'proj-b' }, db).totalTokens).toBe(900);
  });

  it('lists filter options', () => {
    expect(getFilterOptions(makeDb())).toEqual({
      projects: ['proj-a', 'proj-b'],
      providers: ['claude-code'],
      models: ['haiku', 'opus', 'sonnet'],
    });
  });
});

describe('details', () => {
  it('returns null for unknown sessions and tasks', () => {
    const db = makeDb();
    expect(getSessionDetail('claude-code:nope', db)).toBeNull();
    expect(getTaskDetail('claude-code:aaa111', '0', db)).toBeNull();
  });

  it('resolves ordinals to task ids', () => {
    expect(resolveTaskId('claude-code:x', '3')).toBe('claude-code:x:3');
    expect(resolveTaskId('claude-code:x', 'claude-code:x:3')).toBe('claude-code:x:3');
  });

  it('assembles a task with requests, tool calls, agents and a timeline', () => {
    const db = makeDb();
    const z = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, thinkingTokens: 0 };
    const occ = {
      id: 'claude-code:aaa111:0:0', taskId: 'claude-code:aaa111:0', ordinal: 0, kind: 'marked', stepIds: ['s1'], label: 'S1',
      skillName: 'sk', precision: 'exact', precisionNote: null, possibleUnmarkedStepIds: [], isRepeat: false,
      isOutOfOrder: false, isUndeclared: false, startedAt: '2026-11-29T09:00:00.000Z', endedAt: '2026-11-29T09:00:10.000Z',
      messageIds: ['m1'], agentIds: ['ag1'], requestUsage: { ...z, inputTokens: 100, outputTokens: 20 }, causalTokens: 150,
    };
    const detail = {
      skillDefinitions: [], unmarkedDeclaredStepIds: [], usageByModel: { m: { ...z, inputTokens: 100, outputTokens: 20 } },
      steps: [occ], causalBuckets: [{ kind: 'inherited_context', tokens: 5 }],
    };
    db.prepare(
      `INSERT INTO tasks (task_id, session_key, ordinal, kind, title, started_at, ended_at, duration_ms, duration_source, status,
        models_json, skill_names_json, segmentation, model_request_count, tool_call_count, agent_run_count, input_tokens, output_tokens,
        cache_read_tokens, cache_write_5m_tokens, cache_write_1h_tokens, thinking_tokens, total_tokens, detail_json)
       VALUES ('claude-code:aaa111:0', 'claude-code:aaa111', 0, 'prompt', 'Do it', '2026-11-29T09:00:00.000Z', '2026-11-29T09:00:10.000Z',
        10000, 'derived', 'completed', '["m"]', '["sk"]', 'markers', 2, 1, 1, 100, 20, 0, 0, 0, 0, 120, :detail)`,
    ).run({ detail: JSON.stringify(detail) });
    const req = db.prepare(
      `INSERT INTO model_requests (session_id, message_id, provider, request_ref, agent_id, started_at, ended_at, file_key, line, model,
        input_tokens, output_tokens, cache_read_tokens, cache_write_5m_tokens, cache_write_1h_tokens, thinking_tokens, usage_source)
       VALUES ('aaa111', :id, 'claude-code', :ref, :agent, :start, :end, 'f', 1, 'm', :inp, :out, 0, 0, 0, 0, 'top')`,
    );
    req.run({ id: 'm1', ref: 'ref1', agent: null, start: '2026-11-29T09:00:02.000Z', end: '2026-11-29T09:00:05.000Z', inp: 80, out: 15 });
    req.run({ id: 'a1', ref: null, agent: 'ag1', start: '2026-11-29T09:00:06.000Z', end: '2026-11-29T09:00:07.000Z', inp: 20, out: 5 });
    db.prepare(`INSERT INTO requests_sent (session_id, request_ref, provider, at) VALUES ('aaa111', 'ref1', 'claude-code', '2026-11-29T09:00:01.000Z')`).run();
    const tool = db.prepare(
      `INSERT INTO tool_calls (session_id, tool_use_id, provider, message_id, name, at, result_at, status, result_bytes)
       VALUES ('aaa111', :id, 'claude-code', 'm1', :name, '2026-11-29T09:00:05.000Z', :res, 'success', 42)`,
    );
    tool.run({ id: 'tu1', name: 'Bash', res: '2026-11-29T09:00:06.000Z' });
    tool.run({ id: 'tu2', name: '', res: null });
    db.prepare(`INSERT INTO agent_runs (session_id, agent_id, provider, agent_type, description, model, depth) VALUES ('aaa111', 'ag1', 'claude-code', 'Explore', 'scan', 'm', 1)`).run();

    const t = getTaskDetail('claude-code:aaa111', '0', db);
    expect(t).not.toBeNull();
    expect(t?.totalTokens).toBe(120);
    expect(t?.steps[0]?.totalTokens).toBe(120);
    expect(t?.steps[0]?.requests[0]?.durationMs).toBe(4000);
    expect(t?.steps[0]?.requests[0]?.toolCalls.map((c) => c.name)).toEqual(['Bash']);
    expect(t?.steps[0]?.requests[0]?.toolCalls[0]?.durationMs).toBe(1000);
    expect(t?.steps[0]?.agentRuns[0]).toMatchObject({ agentType: 'Explore', totalTokens: 25 });
    expect(t?.usageByAgent.reduce((s, a) => s + a.totalTokens, 0)).toBe(120);
    expect(t?.usageByAgent[0]).toMatchObject({ agentKey: 'main', totalTokens: 95 });
    expect(t?.timeline.map((e) => e.kind)).toEqual(['model_request', 'tool_call', 'subagent', 'tool_result']);
    expect(t?.stepAggregates).toHaveLength(1);
  });
});
