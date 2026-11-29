import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readCompleteLines, readLineBatches } from '@/collection/jsonl-reader';
import { makeTempDir } from '../helpers/fakes';

let dir: string;
let file: string;
beforeEach(() => {
  dir = makeTempDir();
  file = path.join(dir, 'a.jsonl');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('readCompleteLines', () => {
  it('returns numbered lines and does not consume a trailing partial line', async () => {
    fs.writeFileSync(file, 'one\ntwo\npartial');
    const first = await readCompleteLines(file, 0);
    expect(first.lines.map((l) => [l.lineNumber, l.text])).toEqual([[1, 'one'], [2, 'two']]);
    expect(first.endOffset).toBe(8);

    fs.appendFileSync(file, ' line\nthree\n');
    const second = await readCompleteLines(file, first.endOffset, { startLineNumber: 3 });
    expect(second.lines.map((l) => [l.lineNumber, l.text])).toEqual([[3, 'partial line'], [4, 'three']]);
    expect(second.endOffset).toBe(fs.statSync(file).size);
  });

  it('handles CRLF and empty files', async () => {
    fs.writeFileSync(file, 'a\r\nb\r\n\r\n');
    const { lines } = await readCompleteLines(file, 0);
    expect(lines.map((l) => l.text)).toEqual(['a', 'b', '']);
    fs.writeFileSync(file, '');
    expect(await readCompleteLines(file, 0)).toEqual({ lines: [], endOffset: 0 });
  });

  it('keeps multi-byte characters intact across chunk boundaries', async () => {
    const lines = ['héllo wörld ✓ 日本語 😀', 'second 😀😀😀', 'last ñ'];
    fs.writeFileSync(file, lines.join('\n') + '\n');
    for (const chunkSize of [1, 2, 3, 5, 7, 16]) {
      const result = await readCompleteLines(file, 0, { chunkSize });
      expect(result.lines.map((l) => l.text)).toEqual(lines);
      expect(result.endOffset).toBe(fs.statSync(file).size);
    }
  });

  it('resumes from a byte offset with byte-accurate end offsets', async () => {
    fs.writeFileSync(file, 'ñ1\nb2\nc3\n');
    const all = await readCompleteLines(file, 0);
    const resumed = await readCompleteLines(file, all.lines[0]!.endOffset, { startLineNumber: 2 });
    expect(resumed.lines.map((l) => [l.lineNumber, l.text])).toEqual([[2, 'b2'], [3, 'c3']]);
  });

  it('splits output into batches', async () => {
    fs.writeFileSync(file, Array.from({ length: 5 }, (_, i) => `l${i}`).join('\n') + '\n');
    const sizes: number[] = [];
    for await (const batch of readLineBatches(file, 0, { maxLinesPerBatch: 2 })) sizes.push(batch.length);
    expect(sizes).toEqual([2, 2, 1]);
  });
});
