import type { DatabaseSync } from 'node:sqlite';
import { num } from './mappers';

export function recordImportError(db: DatabaseSync, fileKey: string, line: number, reason: string, occurredAt: string): void {
  db.prepare(`
    INSERT INTO import_errors (file_key, line, reason, occurred_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (file_key, line) DO UPDATE SET reason = excluded.reason, occurred_at = excluded.occurred_at`)
    .run(fileKey, line, reason, occurredAt);
}

/** Used on a full re-parse: lines that now parse must not keep a stale error. */
export function clearImportErrors(db: DatabaseSync, fileKey: string): void {
  db.prepare('DELETE FROM import_errors WHERE file_key = ?').run(fileKey);
}

export function countImportErrors(db: DatabaseSync): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM import_errors').get();
  return row ? num(row, 'n') : 0;
}
