import type { IsoTimestamp, RecordPosition } from '@/core/domain/types';

/** Anything with a position in a source file and a timestamp. */
export interface Ordered {
  position: RecordPosition;
  at: IsoTimestamp;
}

export function compareTime(a: IsoTimestamp, b: IsoTimestamp): number {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Same file: by line. Different files: by timestamp. */
export function comparePosition(a: Ordered, b: Ordered): number {
  if (a.position.fileKey === b.position.fileKey) return a.position.line - b.position.line;
  return compareTime(a.at, b.at);
}

export function minTime(a: IsoTimestamp, b: IsoTimestamp): IsoTimestamp {
  return compareTime(a, b) <= 0 ? a : b;
}

export function maxTime(a: IsoTimestamp, b: IsoTimestamp): IsoTimestamp {
  return compareTime(a, b) >= 0 ? a : b;
}
