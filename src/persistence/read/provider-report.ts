import type { DatabaseSync } from 'node:sqlite';
import type { TokenUsage } from '@/core/domain/types';
import { rowToProviderReport, str } from '@/persistence/mappers';
import { one } from './util';

/** Raw last provider report (cost-state) of the session's main transcript, as imported. Not fork-adjusted. */
export function queryLastProviderReport(db: DatabaseSync, sessionId: string): Record<string, TokenUsage> | null {
  const row = one(
    db,
    `SELECT * FROM provider_reports
     WHERE session_id = :session_id AND file_key IN (SELECT file_key FROM source_files WHERE session_id = :session_id AND role = 'main')
     ORDER BY line DESC LIMIT 1`,
    { session_id: sessionId },
  );
  return row ? rowToProviderReport(row).byModel : null;
}

export interface MainSourceFile {
  absolutePath: string;
  missingOnDisk: boolean;
}

export function queryMainSourceFile(db: DatabaseSync, sessionId: string): MainSourceFile | null {
  const row = one(
    db,
    "SELECT absolute_path, missing_on_disk FROM source_files WHERE session_id = :session_id AND role = 'main' ORDER BY file_key LIMIT 1",
    { session_id: sessionId },
  );
  return row ? { absolutePath: str(row, 'absolute_path'), missingOnDisk: Number(row.missing_on_disk) !== 0 } : null;
}
