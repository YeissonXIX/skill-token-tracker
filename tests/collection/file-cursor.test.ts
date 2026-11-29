import { describe, expect, it } from 'vitest';
import { decideRead, type CursorState } from '@/collection/file-cursor';

const cursor: CursorState = { inode: 10, sizeBytes: 100, mtimeMs: 1000, byteOffset: 100, parserVersion: '1' };
const stat = { inode: 10, sizeBytes: 100, mtimeMs: 1000 };

describe('decideRead', () => {
  it('reads new files from 0', () => {
    expect(decideRead(null, stat, '1')).toEqual({ action: 'read', fromOffset: 0, reason: 'new' });
  });
  it('skips unchanged files', () => {
    expect(decideRead(cursor, stat, '1')).toEqual({ action: 'skip' });
  });
  it('appends from the stored offset when the file grew', () => {
    expect(decideRead(cursor, { ...stat, sizeBytes: 150, mtimeMs: 2000 }, '1')).toEqual({ action: 'read', fromOffset: 100, reason: 'append' });
  });
  it('resumes at the offset, not the size, when a partial line was left', () => {
    const partial = { ...cursor, byteOffset: 90 };
    expect(decideRead(partial, { ...stat, sizeBytes: 120, mtimeMs: 2000 }, '1')).toEqual({ action: 'read', fromOffset: 90, reason: 'append' });
    expect(decideRead(partial, stat, '1')).toEqual({ action: 'skip' });
  });
  it('re-parses from 0 on inode change, shrink or parser version change', () => {
    expect(decideRead(cursor, { ...stat, inode: 11 }, '1')).toMatchObject({ fromOffset: 0, reason: 'inode_changed' });
    expect(decideRead(cursor, { ...stat, sizeBytes: 50, mtimeMs: 2000 }, '1')).toMatchObject({ fromOffset: 0, reason: 'shrunk' });
    expect(decideRead(cursor, stat, '2')).toMatchObject({ fromOffset: 0, reason: 'parser_changed' });
  });
});

it('reparses a same-size rewrite instead of skipping the changed contents', () => {
  expect(decideRead(cursor, { ...stat, mtimeMs: 2000 }, '1')).toEqual({ action: 'read', fromOffset: 0, reason: 'rewritten' });
});
