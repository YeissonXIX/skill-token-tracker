import type { DatabaseSync } from 'node:sqlite';
import type { ProviderId } from '@/core/domain/types';
import type { SourceFile } from '@/providers/types';
import { num, numOrNull, str, strOrNull, type Row } from './mappers';

/** Cursor state of one source file (row of `source_files`). */
export interface SourceFileState {
  fileKey: string;
  provider: ProviderId;
  absolutePath: string;
  sessionId: string;
  role: 'main' | 'subagent';
  agentId: string | null;
  inode: number | null;
  sizeBytes: number;
  mtimeMs: number;
  birthtimeMs: number | null;
  byteOffset: number;
  lineCount: number;
  parserVersion: string;
  missingOnDisk: boolean;
  lastScannedAt: string | null;
  lastError: string | null;
}

export function rowToSourceFileState(row: Row): SourceFileState {
  return {
    fileKey: str(row, 'file_key'),
    provider: str(row, 'provider') as ProviderId,
    absolutePath: str(row, 'absolute_path'),
    sessionId: str(row, 'session_id'),
    role: str(row, 'role') === 'subagent' ? 'subagent' : 'main',
    agentId: strOrNull(row, 'agent_id'),
    inode: numOrNull(row, 'inode'),
    sizeBytes: num(row, 'size_bytes'),
    mtimeMs: num(row, 'mtime_ms'),
    birthtimeMs: numOrNull(row, 'birthtime_ms'),
    byteOffset: num(row, 'byte_offset'),
    lineCount: num(row, 'line_count'),
    parserVersion: str(row, 'parser_version'),
    missingOnDisk: num(row, 'missing_on_disk') !== 0,
    lastScannedAt: strOrNull(row, 'last_scanned_at'),
    lastError: strOrNull(row, 'last_error'),
  };
}

export function sourceFileToParams(state: SourceFileState): Record<string, string | number | null> {
  return {
    file_key: state.fileKey,
    provider: state.provider,
    absolute_path: state.absolutePath,
    session_id: state.sessionId,
    role: state.role,
    agent_id: state.agentId,
    inode: state.inode,
    size_bytes: state.sizeBytes,
    mtime_ms: state.mtimeMs,
    birthtime_ms: state.birthtimeMs,
    byte_offset: state.byteOffset,
    line_count: state.lineCount,
    parser_version: state.parserVersion,
    missing_on_disk: state.missingOnDisk ? 1 : 0,
    last_scanned_at: state.lastScannedAt,
    last_error: state.lastError,
  };
}

/** A zeroed cursor for a file seen for the first time. */
export function newSourceFileState(source: SourceFile, parserVersion: string): SourceFileState {
  return {
    fileKey: source.fileKey,
    provider: source.provider,
    absolutePath: source.absolutePath,
    sessionId: source.sessionId,
    role: source.role,
    agentId: source.agentId,
    inode: null,
    sizeBytes: 0,
    mtimeMs: 0,
    birthtimeMs: null,
    byteOffset: 0,
    lineCount: 0,
    parserVersion,
    missingOnDisk: false,
    lastScannedAt: null,
    lastError: null,
  };
}

export function getSourceFile(db: DatabaseSync, fileKey: string): SourceFileState | null {
  const row = db.prepare('SELECT * FROM source_files WHERE file_key = ?').get(fileKey);
  return row ? rowToSourceFileState(row) : null;
}

export function listSourceFiles(db: DatabaseSync, provider?: ProviderId): SourceFileState[] {
  const rows = provider
    ? db.prepare('SELECT * FROM source_files WHERE provider = ? ORDER BY file_key').all(provider)
    : db.prepare('SELECT * FROM source_files ORDER BY file_key').all();
  return rows.map(rowToSourceFileState);
}

export function upsertSourceFile(db: DatabaseSync, state: SourceFileState): void {
  db.prepare(`
    INSERT INTO source_files (
      file_key, provider, absolute_path, session_id, role, agent_id, inode, size_bytes, mtime_ms, birthtime_ms,
      byte_offset, line_count, parser_version, missing_on_disk, last_scanned_at, last_error
    ) VALUES (
      :file_key, :provider, :absolute_path, :session_id, :role, :agent_id, :inode, :size_bytes, :mtime_ms, :birthtime_ms,
      :byte_offset, :line_count, :parser_version, :missing_on_disk, :last_scanned_at, :last_error
    ) ON CONFLICT (file_key) DO UPDATE SET
      provider = excluded.provider, absolute_path = excluded.absolute_path, session_id = excluded.session_id,
      role = excluded.role, agent_id = excluded.agent_id, inode = excluded.inode, size_bytes = excluded.size_bytes,
      mtime_ms = excluded.mtime_ms, birthtime_ms = excluded.birthtime_ms, byte_offset = excluded.byte_offset,
      line_count = excluded.line_count, parser_version = excluded.parser_version,
      missing_on_disk = excluded.missing_on_disk, last_scanned_at = excluded.last_scanned_at,
      last_error = excluded.last_error`).run(sourceFileToParams(state));
}

export function setMissingOnDisk(db: DatabaseSync, fileKey: string, missing: boolean): void {
  db.prepare('UPDATE source_files SET missing_on_disk = ? WHERE file_key = ?').run(missing ? 1 : 0, fileKey);
}

export function setLastError(db: DatabaseSync, fileKey: string, error: string | null): void {
  db.prepare('UPDATE source_files SET last_error = ? WHERE file_key = ?').run(error, fileKey);
}

export function countSourceFiles(db: DatabaseSync): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM source_files').get();
  return row ? num(row, 'n') : 0;
}

export function latestScanAt(db: DatabaseSync): string | null {
  const row = db.prepare('SELECT MAX(last_scanned_at) AS t FROM source_files').get();
  return row ? strOrNull(row, 't') : null;
}
