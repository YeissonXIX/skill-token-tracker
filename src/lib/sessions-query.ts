import type { SessionListQuery, SessionSort } from '@/services/types';

export const SESSIONS_PAGE_SIZE = 25;

export type RawSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.length > 0 ? v : undefined;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Parses /sessions query params into a service query. Invalid values are ignored. */
export function parseSessionsQuery(params: RawSearchParams): SessionListQuery {
  const sort: SessionSort = first(params.sort) === 'total_tokens' ? 'total_tokens' : 'recent_activity';
  const page = Number.parseInt(first(params.page) ?? '1', 10);
  const from = first(params.from);
  const to = first(params.to);
  const query: SessionListQuery = {
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: SESSIONS_PAGE_SIZE,
    sort,
  };
  const search = first(params.q);
  const project = first(params.project);
  const provider = first(params.provider);
  const model = first(params.model);
  if (search) query.search = search;
  if (project) query.project = project;
  if (provider) query.provider = provider;
  if (model) query.model = model;
  if (from && DATE.test(from)) query.from = `${from}T00:00:00.000Z`;
  if (to && DATE.test(to)) query.to = `${to}T23:59:59.999Z`;
  return query;
}

/** The raw (string) params that identify the current filters, for building page/sort links. */
export function activeParams(params: RawSearchParams): Record<string, string | undefined> {
  return {
    q: first(params.q),
    project: first(params.project),
    provider: first(params.provider),
    model: first(params.model),
    from: first(params.from),
    to: first(params.to),
    sort: first(params.sort),
  };
}
