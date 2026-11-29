import type { NormalizedRecord, ProviderId } from '@/core/domain/types';

/**
 * A source file the collector should tail.
 * The collector owns reading bytes; the adapter owns interpreting lines.
 */
export interface SourceFile {
  provider: ProviderId;
  /** Absolute path on disk. */
  absolutePath: string;
  /** Path relative to the provider root; used as RecordPosition.fileKey. */
  fileKey: string;
  /** Session the file belongs to (main transcript or subagent transcript). */
  sessionId: string;
  role: 'main' | 'subagent';
  /** For subagent files: the agent id taken from the file name. */
  agentId: string | null;
}

export interface ParseContext {
  source: SourceFile;
  /** 1-based line number of `line`. */
  lineNumber: number;
}

export type LineParseResult =
  | { ok: true; records: NormalizedRecord[] }
  /** Malformed or unsupported line. The collector logs it to import_errors and continues. */
  | { ok: false; reason: string };

/**
 * Contract every provider integration implements.
 * Adapters are pure with respect to the database: they never write to SQLite.
 */
export interface ProviderAdapter {
  readonly id: ProviderId;
  /** Bumped whenever parsing semantics change; forces a full re-parse of known files. */
  readonly parserVersion: string;
  /** Root directories to watch (e.g. ~/.claude/projects). */
  roots(): string[];
  /** Lists every source file currently on disk. */
  discover(): Promise<SourceFile[]>;
  /** Classifies an absolute path seen by the watcher; null when it is not a source file. */
  classify(absolutePath: string): SourceFile | null;
  /** Parses one complete JSONL line. Must never throw. */
  parseLine(line: string, context: ParseContext): LineParseResult;
  /**
   * Reads side metadata that is not in JSONL (e.g. subagent .meta.json).
   * Returns records to persist alongside the transcript, or [] when absent.
   */
  readSidecar(source: SourceFile): Promise<NormalizedRecord[]>;
}
