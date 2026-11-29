import type { DatabaseSync } from 'node:sqlite';
import type { Params, Row } from '@/persistence/mappers';
import { all, one } from './util';

export interface SessionRowFilters {
  search?: string;
  project?: string;
  provider?: string;
  model?: string;
  from?: string;
  to?: string;
}

export type SessionRowSort = 'recent_activity' | 'total_tokens';

function where(filters: SessionRowFilters): { sql: string; params: Params } {
  const clauses: string[] = [];
  const params: Params = {};
  if (filters.search) {
    clauses.push(
      `(title LIKE :search ESCAPE '\\' OR project_name LIKE :search ESCAPE '\\' OR session_id LIKE :searchPrefix ESCAPE '\\')`,
    );
    const escaped = filters.search.replace(/[\\%_]/g, (c) => `\\${c}`);
    params.search = `%${escaped}%`;
    params.searchPrefix = `${escaped}%`;
  }
  if (filters.project) {
    clauses.push('project_name = :project');
    params.project = filters.project;
  }
  if (filters.provider) {
    clauses.push('provider = :provider');
    params.provider = filters.provider;
  }
  if (filters.model) {
    clauses.push('models_json LIKE :model');
    params.model = `%${JSON.stringify(filters.model).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  }
  if (filters.from) {
    clauses.push('last_activity_at >= :from');
    params.from = filters.from;
  }
  if (filters.to) {
    clauses.push('last_activity_at <= :to');
    params.to = filters.to;
  }
  return { sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export function querySessionRows(
  db: DatabaseSync,
  filters: SessionRowFilters,
  sort: SessionRowSort,
  limit: number,
  offset: number,
): Row[] {
  const w = where(filters);
  const order = sort === 'total_tokens' ? '(total_tokens + auxiliary_tokens) DESC, last_activity_at DESC' : 'last_activity_at DESC';
  return all(
    db,
    `SELECT session_key, session_id, title, project_name, provider, primary_model, models_json, first_activity_at,
            last_activity_at, task_count, total_tokens, auxiliary_tokens, duration_ms, reconciliation_status
     FROM sessions ${w.sql} ORDER BY ${order}, session_key LIMIT :limit OFFSET :offset`,
    { ...w.params, limit, offset },
  );
}

export interface SessionSummaryRow {
  totalSessions: number;
  totalTasks: number;
  totalTokens: number;
  totalAuxiliaryTokens: number;
  totalDurationMs: number;
}

export function querySessionSummary(db: DatabaseSync, filters: SessionRowFilters): SessionSummaryRow {
  const w = where(filters);
  const row = one(
    db,
    `SELECT COUNT(*) AS n, COALESCE(SUM(task_count), 0) AS tasks, COALESCE(SUM(total_tokens), 0) AS tokens,
            COALESCE(SUM(auxiliary_tokens), 0) AS aux, COALESCE(SUM(duration_ms), 0) AS dur
     FROM sessions ${w.sql}`,
    w.params,
  );
  const n = (key: string): number => Number(row?.[key] ?? 0);
  return {
    totalSessions: n('n'),
    totalTasks: n('tasks'),
    totalTokens: n('tokens'),
    totalAuxiliaryTokens: n('aux'),
    totalDurationMs: n('dur'),
  };
}

export function queryFilterOptions(db: DatabaseSync): { projects: string[]; providers: string[]; models: string[] } {
  const strings = (rows: Row[], key: string): string[] =>
    rows.flatMap((r) => (typeof r[key] === 'string' ? [r[key] as string] : []));
  const projects = strings(
    all(db, 'SELECT DISTINCT project_name FROM sessions WHERE project_name IS NOT NULL ORDER BY project_name'),
    'project_name',
  );
  const providers = strings(all(db, 'SELECT DISTINCT provider FROM sessions ORDER BY provider'), 'provider');
  const models = new Set<string>();
  for (const json of strings(all(db, 'SELECT models_json FROM sessions'), 'models_json')) {
    for (const m of JSON.parse(json) as string[]) models.add(m);
  }
  return { projects, providers, models: [...models].sort() };
}

export function querySessionRow(db: DatabaseSync, sessionKey: string): Row | null {
  return one(db, 'SELECT * FROM sessions WHERE session_key = :key', { key: sessionKey });
}

export function queryTaskRowsOfSession(db: DatabaseSync, sessionKey: string): Row[] {
  return all(
    db,
    `SELECT task_id, ordinal, title, started_at, duration_ms, duration_source, status, models_json, skill_names_json,
            segmentation, model_request_count, tool_call_count, input_tokens, output_tokens, cache_read_tokens,
            cache_write_5m_tokens, cache_write_1h_tokens, thinking_tokens, total_tokens
     FROM tasks WHERE session_key = :key ORDER BY ordinal`,
    { key: sessionKey },
  );
}

export function queryTaskRow(db: DatabaseSync, taskId: string): Row | null {
  return one(db, 'SELECT * FROM tasks WHERE task_id = :id', { id: taskId });
}
