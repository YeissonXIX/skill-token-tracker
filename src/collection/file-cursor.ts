/**
 * Incremental-read decision for one source file.
 * The skip / append / re-parse rules follow the byte-offset cursor design of
 * agent-trail (MIT License); this is an independent implementation.
 */

/** The part of a stored cursor the decision needs. */
export interface CursorState {
  inode: number | null;
  sizeBytes: number;
  mtimeMs: number;
  byteOffset: number;
  parserVersion: string;
}

export interface FileStat {
  inode: number;
  sizeBytes: number;
  mtimeMs: number;
}

export type ReadDecision =
  | { action: 'skip' }
  | { action: 'read'; fromOffset: number; reason: 'new' | 'append' | 'inode_changed' | 'shrunk' | 'parser_changed' | 'rewritten' };

export function decideRead(previous: CursorState | null, stat: FileStat, parserVersion: string): ReadDecision {
  if (!previous) return { action: 'read', fromOffset: 0, reason: 'new' };
  if (previous.parserVersion !== parserVersion) return { action: 'read', fromOffset: 0, reason: 'parser_changed' };
  if (previous.inode !== null && previous.inode !== stat.inode) return { action: 'read', fromOffset: 0, reason: 'inode_changed' };
  if (stat.sizeBytes < previous.byteOffset || stat.sizeBytes < previous.sizeBytes) return { action: 'read', fromOffset: 0, reason: 'shrunk' };
  if (stat.sizeBytes === previous.sizeBytes && stat.mtimeMs === previous.mtimeMs) return { action: 'skip' };
  if (stat.sizeBytes === previous.sizeBytes) return { action: 'read', fromOffset: 0, reason: 'rewritten' };
  return { action: 'read', fromOffset: previous.byteOffset, reason: 'append' };
}
