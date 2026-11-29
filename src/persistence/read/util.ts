import type { DatabaseSync } from 'node:sqlite';
import type { Params, Row } from '@/persistence/mappers';

export function all(db: DatabaseSync, sql: string, params: Params = {}): Row[] {
  return db.prepare(sql).all(params) as Row[];
}

export function one(db: DatabaseSync, sql: string, params: Params = {}): Row | null {
  return (db.prepare(sql).get(params) as Row | undefined) ?? null;
}

/** Builds `:p0, :p1, ...` placeholders and their params for an IN list. */
export function inList(prefix: string, values: readonly string[]): { sql: string; params: Params } {
  const params: Params = {};
  const names = values.map((value, i) => {
    params[`${prefix}${i}`] = value;
    return `:${prefix}${i}`;
  });
  return { sql: names.length > 0 ? names.join(', ') : 'NULL', params };
}
