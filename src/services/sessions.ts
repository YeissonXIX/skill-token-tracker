import type { DatabaseSync } from 'node:sqlite';
import type { ReconciliationModel } from '@/core/domain/types';
import { getDb } from '@/persistence/db';
import { rowToUsage, str, strOrNull, num } from '@/persistence/mappers';
import {
  queryFilterOptions,
  querySessionRow,
  querySessionRows,
  querySessionSummary,
  queryTaskRowsOfSession,
  type SessionRowFilters,
} from '@/persistence/read/sessions';
import { isActive, rowToSessionListItem, rowToTaskListItem } from './mapping';
import type {
  FilterOptions,
  Page,
  SessionDetail,
  SessionListItem,
  SessionListQuery,
  SessionListSummary,
} from './types';

function filtersOf(query: Partial<SessionListQuery>): SessionRowFilters {
  const filters: SessionRowFilters = {};
  if (query.search?.trim()) filters.search = query.search.trim();
  if (query.project) filters.project = query.project;
  if (query.provider) filters.provider = query.provider;
  if (query.model) filters.model = query.model;
  if (query.from) filters.from = query.from;
  if (query.to) filters.to = query.to;
  return filters;
}

export function listSessions(
  query: SessionListQuery,
  db: DatabaseSync = getDb(),
  now: Date = new Date(),
): Page<SessionListItem> {
  const filters = filtersOf(query);
  const pageSize = Math.max(1, query.pageSize);
  const page = Math.max(1, query.page);
  const rows = querySessionRows(db, filters, query.sort, pageSize, (page - 1) * pageSize);
  return {
    items: rows.map((row) => rowToSessionListItem(row, now)),
    page,
    pageSize,
    totalItems: querySessionSummary(db, filters).totalSessions,
  };
}

/** Summary of the filtered set (ignores paging and sorting). */
export function getSessionsSummary(
  filters: Partial<SessionListQuery>,
  db: DatabaseSync = getDb(),
): SessionListSummary {
  return querySessionSummary(db, filtersOf(filters));
}

export function getFilterOptions(db: DatabaseSync = getDb()): FilterOptions {
  return queryFilterOptions(db);
}

export function getSessionDetail(
  sessionKey: string,
  db: DatabaseSync = getDb(),
  now: Date = new Date(),
): SessionDetail | null {
  const row = querySessionRow(db, sessionKey);
  if (!row) return null;
  const lastActivityAt = str(row, 'last_activity_at');
  return {
    sessionKey,
    sessionId: str(row, 'session_id'),
    title: str(row, 'title'),
    projectName: strOrNull(row, 'project_name'),
    projectPath: strOrNull(row, 'project_path'),
    provider: str(row, 'provider'),
    models: JSON.parse(str(row, 'models_json')) as string[],
    gitBranch: strOrNull(row, 'git_branch'),
    createdAt: str(row, 'first_activity_at'),
    lastActivityAt,
    durationMs: num(row, 'duration_ms'),
    usage: rowToUsage(row),
    totalTokens: num(row, 'total_tokens'),
    taskCount: num(row, 'task_count'),
    toolCallCount: num(row, 'tool_call_count'),
    modelRequestCount: num(row, 'model_request_count'),
    forkedFromSessionId: strOrNull(row, 'forked_from_session_id'),
    inheritedMessageCount: num(row, 'inherited_message_count'),
    reconciliation: JSON.parse(str(row, 'reconciliation_json')) as ReconciliationModel,
    isActive: isActive(lastActivityAt, now),
    tasks: queryTaskRowsOfSession(db, sessionKey).map(rowToTaskListItem),
  };
}
