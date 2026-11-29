/**
 * Incremental JSONL reader: reads complete lines from a byte offset, in chunks.
 *
 * The chunked tail-reading approach (a trailing partial line is not consumed, offsets are byte
 * based) follows agent-trail (MIT License);
 * this is an independent implementation.
 */
import fs from 'node:fs/promises';

export interface JsonlLine {
  /** 1-based line number in the file. */
  lineNumber: number;
  /** Line text without the line terminator (`\n` or `\r\n`). */
  text: string;
  /** Byte offset just past this line's terminator. */
  endOffset: number;
}

export interface ReadOptions {
  /** Line number of the first line starting at `fromOffset`. Default 1. */
  startLineNumber?: number;
  /** Read chunk size in bytes. Default 1 MiB. */
  chunkSize?: number;
  /** Maximum lines per yielded batch. Default 2000. */
  maxLinesPerBatch?: number;
}

const NEWLINE = 0x0a;
const CARRIAGE_RETURN = 0x0d;

/**
 * Yields batches of complete lines starting at `fromOffset`. Bytes after the last newline
 * (a partially written line) are never consumed: the caller's next offset is the `endOffset`
 * of the last line it received. Lines are decoded one at a time, so multi-byte UTF-8 sequences
 * split across chunk boundaries are always intact.
 */
export async function* readLineBatches(filePath: string, fromOffset: number, options: ReadOptions = {}): AsyncGenerator<JsonlLine[]> {
  const chunkSize = options.chunkSize ?? 1024 * 1024;
  const maxLines = options.maxLinesPerBatch ?? 2000;
  let lineNumber = options.startLineNumber ?? 1;
  const handle = await fs.open(filePath, 'r');
  try {
    const buffer = Buffer.allocUnsafe(chunkSize);
    let position = fromOffset;
    /** Bytes of the current unterminated line, seen so far. */
    let pieces: Buffer[] = [];
    let batch: JsonlLine[] = [];

    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, chunkSize, position);
      if (bytesRead === 0) break;
      const chunk = Buffer.from(buffer.subarray(0, bytesRead));
      let segmentStart = 0;
      for (let i = chunk.indexOf(NEWLINE); i !== -1; i = chunk.indexOf(NEWLINE, segmentStart)) {
        pieces.push(chunk.subarray(segmentStart, i));
        const endOffset = position + i + 1;
        let lineBytes = pieces.length === 1 ? (pieces[0] as Buffer) : Buffer.concat(pieces);
        if (lineBytes.length > 0 && lineBytes[lineBytes.length - 1] === CARRIAGE_RETURN) {
          lineBytes = lineBytes.subarray(0, lineBytes.length - 1);
        }
        batch.push({ lineNumber, text: lineBytes.toString('utf8'), endOffset });
        lineNumber += 1;
        pieces = [];
        segmentStart = i + 1;
        if (batch.length >= maxLines) {
          yield batch;
          batch = [];
        }
      }
      if (segmentStart < chunk.length) pieces.push(chunk.subarray(segmentStart));
      position += bytesRead;
    }
    if (batch.length > 0) yield batch;
  } finally {
    await handle.close();
  }
}

/** Convenience for tests and small files: all complete lines plus the offset after the last one. */
export async function readCompleteLines(
  filePath: string,
  fromOffset: number,
  options: ReadOptions = {},
): Promise<{ lines: JsonlLine[]; endOffset: number }> {
  const lines: JsonlLine[] = [];
  for await (const batch of readLineBatches(filePath, fromOffset, options)) lines.push(...batch);
  const last = lines[lines.length - 1];
  return { lines, endOffset: last ? last.endOffset : fromOffset };
}
