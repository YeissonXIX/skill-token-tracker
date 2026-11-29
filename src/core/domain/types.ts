/**
 * Domain contracts for Skill Token Tracker.
 *
 * Owned by the architect (Opus). Implementers must not change these types
 * without escalating: every layer depends on them.
 *
 * Layers:
 *   Provider adapters  -> produce NormalizedRecord[] (provider-specific parsing)
 *   Core (this folder) -> pure functions: NormalizedRecord[] -> SessionModel
 *   Persistence        -> stores NormalizedRecord rows and the derived SessionModel
 *   Services / UI      -> read derived rows
 *
 * See docs/metrics.md for the exact semantics of every number.
 */

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export type ProviderId = 'claude-code';

/** ISO-8601 timestamp string as written by the provider (UTC). */
export type IsoTimestamp = string;

/**
 * Stable ordering key inside one source file: (fileKey, line number).
 * Records from the same file are ordered by `line`. Records from different
 * files (main transcript vs subagent transcript) are ordered by timestamp.
 */
export interface RecordPosition {
  /** Path of the source file relative to the provider root. */
  fileKey: string;
  /** 1-based line number inside the file. */
  line: number;
}

/**
 * Provider-reported token usage of one model request (or an aggregate of them).
 * All values are non-negative integers. Nothing here is estimated.
 */
export interface TokenUsage {
  /** Uncached input tokens (after the last cache breakpoint). */
  inputTokens: number;
  /** Output tokens, including thinking tokens. */
  outputTokens: number;
  /** Tokens read from the prompt cache. */
  cacheReadTokens: number;
  /** Tokens written to the cache with a 5-minute TTL. */
  cacheWrite5mTokens: number;
  /** Tokens written to the cache with a 1-hour TTL. */
  cacheWrite1hTokens: number;
  /** Subset of outputTokens that was thinking. Informational, never added to totals. */
  thinkingTokens: number;
}

/** Attribution confidence. Applies to "which bucket these tokens belong to", never to the token counts themselves. */
export type Precision = 'exact' | 'estimated' | 'unattributed';

// ---------------------------------------------------------------------------
// Normalized records (adapter output)
// ---------------------------------------------------------------------------

export type UserTurnKind =
  /** A real prompt typed or sent by the user. Starts a task. */
  | 'prompt'
  /** A slash command invocation (`/name args`). Starts a task if it triggers model requests. */
  | 'slash_command'
  /** Injected skill instructions (SKILL.md content). Never a task. */
  | 'skill_content'
  /** Any other meta / system-injected user record. Never a task. */
  | 'meta'
  /** Output of a local command (no model involved). Never a task. */
  | 'local_output'
  /** "[Request interrupted by user]" style markers. Marks the current task as interrupted. */
  | 'interrupt'
  /** Summary injected after a context compaction. Never a task. */
  | 'compact_summary'
  /** Tool results delivered to the model. Never a task. */
  | 'tool_result';

export interface DeclaredStep {
  /** Marker id, e.g. "verify-branches" from `[step: verify-branches]`. Lowercase. */
  id: string;
  /** Human label: the text following the marker on the same line, trimmed; falls back to the id. */
  name: string;
  /** 0-based position in the SKILL.md. */
  index: number;
}

export interface UserTurnRecord {
  kind: 'user_turn';
  provider: ProviderId;
  uuid: string;
  sessionId: string;
  /** null for subagent transcripts and some local commands. */
  promptId: string | null;
  /** null when the record belongs to the main thread. */
  agentId: string | null;
  at: IsoTimestamp;
  position: RecordPosition;
  turnKind: UserTurnKind;
  /** Sanitized preview (<= 120 chars, tags stripped). Only for 'prompt' and 'slash_command'. */
  textPreview: string | null;
  /** For 'slash_command': the command name without the slash. */
  commandName: string | null;
  /** For 'skill_content': the skill that was loaded and the steps it declares. */
  skill: {
    name: string;
    /** Tool use that loaded it (Skill tool), or null for slash commands. */
    sourceToolUseId: string | null;
    declaredSteps: DeclaredStep[];
    /** sha256 of the declared steps (ids + names, in order). Identifies the skill version structurally. */
    definitionSignature: string;
  } | null;
}

export interface ModelRequestRecord {
  kind: 'model_request';
  provider: ProviderId;
  /** Provider message id (dedup key). One per API response. */
  messageId: string;
  requestId: string | null;
  sessionId: string;
  /** null = main thread. */
  agentId: string | null;
  /** Timestamp of the first content block record. */
  startedAt: IsoTimestamp;
  /** Timestamp of the last content block record. */
  endedAt: IsoTimestamp;
  /** Id of the matching RequestSentRecord (Claude Code `requestRef`); core joins it to compute duration. */
  requestRef: string | null;
  /** Position of the first record of the response. */
  position: RecordPosition;
  model: string;
  usage: TokenUsage;
  /** 'top_level' or 'iterations' (summed). See docs/metrics.md. */
  usageSource: 'top_level' | 'iterations';
  stopReason: string | null;
  /** Skill attributed by the provider for this request (attributionSkill), if any. */
  skillName: string | null;
  /** Step marker ids found in this request's text blocks, in order. 'end' is a valid id. */
  stepMarkers: string[];
  /**
   * Preview (<= 80 chars, first line) of the first text block of the response, if any.
   * Core treats it as narration only when the request also calls tools and has no step markers.
   */
  narrationPreview: string | null;
  /** tool_use ids emitted by this request, in order. */
  toolUseIds: string[];
}

export type ToolCallStatus = 'success' | 'error' | 'interrupted' | 'pending';

export interface ToolCallRecord {
  kind: 'tool_call';
  provider: ProviderId;
  toolUseId: string;
  messageId: string;
  sessionId: string;
  agentId: string | null;
  name: string;
  /** Short human label, e.g. Bash `description`, Read `file_path` (<= 200 chars). */
  label: string | null;
  at: IsoTimestamp;
}

export interface ToolResultRecord {
  kind: 'tool_result';
  provider: ProviderId;
  toolUseId: string;
  sessionId: string;
  agentId: string | null;
  at: IsoTimestamp;
  position: RecordPosition;
  status: ToolCallStatus;
  /** Size of the result content in bytes (UTF-8). Used only for estimated causal splits. */
  resultBytes: number;
  /** Subagent spawned by this tool call, if any. */
  spawnedAgentId: string | null;
}

export interface AgentRunRecord {
  kind: 'agent_run';
  provider: ProviderId;
  agentId: string;
  sessionId: string;
  /** tool_use id in the parent transcript (main or another subagent). */
  parentToolUseId: string | null;
  agentType: string | null;
  description: string | null;
  model: string | null;
  depth: number;
}

export interface RequestSentRecord {
  kind: 'request_sent';
  provider: ProviderId;
  /** Id that assistant records reference (requestRef). */
  requestRef: string;
  sessionId: string;
  agentId: string | null;
  at: IsoTimestamp;
  model: string | null;
}

export type SessionEventRecord =
  | { kind: 'turn_duration'; provider: ProviderId; sessionId: string; at: IsoTimestamp; position: RecordPosition; durationMs: number }
  | { kind: 'compaction'; provider: ProviderId; sessionId: string; at: IsoTimestamp; position: RecordPosition; trigger: string | null; preTokens: number | null; postTokens: number | null }
  | { kind: 'api_error'; provider: ProviderId; sessionId: string; at: IsoTimestamp; position: RecordPosition; message: string | null };

export interface SessionMetaRecord {
  kind: 'session_meta';
  provider: ProviderId;
  sessionId: string;
  position: RecordPosition;
  title: string | null;
  titleSource: 'custom' | 'ai' | null;
  cwd: string | null;
  gitBranch: string | null;
  cliVersion: string | null;
}

/** Cumulative counters written by the provider itself (Claude Code `cost-state`). */
export interface ProviderReportRecord {
  kind: 'provider_report';
  provider: ProviderId;
  sessionId: string;
  position: RecordPosition;
  byModel: Record<string, TokenUsage>;
}

export type NormalizedRecord =
  | UserTurnRecord
  | ModelRequestRecord
  | ToolCallRecord
  | ToolResultRecord
  | AgentRunRecord
  | RequestSentRecord
  | SessionEventRecord
  | SessionMetaRecord
  | ProviderReportRecord;

// ---------------------------------------------------------------------------
// Core inputs
// ---------------------------------------------------------------------------

/**
 * One line of an assistant response produces a partial ModelRequestRecord.
 * Persistence merges partials of the same (sessionId, messageId) with core's
 * `mergeModelRequest` (max usage per category, ordered union of markers and tool ids,
 * earliest start, latest end, first non-null narration). The merge is idempotent.
 */

/** Everything core needs to rebuild one session. Assembled by the pipeline from SQLite. */
export interface SessionBuildInput {
  provider: ProviderId;
  sessionId: string;
  /** All normalized records of the session: main transcript and subagent transcripts. */
  records: NormalizedRecord[];
  /** Message ids owned by the fork parent: shown, never counted here. */
  inheritedMessageIds: string[];
  forkParent: {
    sessionId: string;
    /** Parent's provider report at the branch point; null when it cannot be located. */
    reportAtBranch: Record<string, TokenUsage> | null;
  } | null;
  /** Used for `in_progress` status. Injected to keep core pure. */
  now: IsoTimestamp;
}

/** Per-session summary used to detect forks across sessions (main transcript only). */
export interface ForkResolutionInput {
  sessionId: string;
  fileBirthtimeMs: number | null;
  /** Model requests of the main transcript with the line of their first record. */
  requests: Array<{ messageId: string; line: number }>;
  /** Lines of provider reports in the main transcript. */
  reportLines: number[];
}

export interface ForkRelation {
  parentSessionId: string;
  childSessionId: string;
  inheritedMessageIds: string[];
  /** Line (in the parent file) of the parent's report at the branch point, or null. */
  parentReportAtBranchLine: number | null;
}

// ---------------------------------------------------------------------------
// Derived model (core output)
// ---------------------------------------------------------------------------

export type TaskStatus = 'completed' | 'interrupted' | 'error' | 'in_progress' | 'unknown';

export type ReconciliationStatus =
  /** Snapshots monotonic and final report >= transcript in every category. */
  | 'verified'
  /** Fork: parent's snapshot at the branch point subtracted. */
  | 'fork_adjusted'
  /** Non-monotonic snapshots: runs summed. Estimated. */
  | 'reconstructed'
  /** Report < transcript, or fork parent not found. Only transcript totals are trusted. */
  | 'unverified'
  /** No provider report. Transcript totals are a lower bound. */
  | 'floor';

export type StepOccurrenceKind =
  /** Opened by one or more `[step: id]` markers. */
  | 'marked'
  /** Requests before the first marker of a marked task. */
  | 'setup'
  /** Requests after `[step: end]`. */
  | 'wrap_up'
  /** Heuristic phase opened by assistant narration (no markers in the task). */
  | 'inferred'
  /** Task without markers or narration: everything in one group. */
  | 'unsegmented';

export interface StepOccurrence {
  /** Stable id: `${taskId}:${ordinal}`. */
  id: string;
  taskId: string;
  /** 0-based execution order inside the task. */
  ordinal: number;
  kind: StepOccurrenceKind;
  /** Marker ids that opened this occurrence (several = executed in the same request). Empty for non-marked kinds. */
  stepIds: string[];
  /** Display label: declared names joined with " + ", narration preview, or a kind label. */
  label: string;
  /** Skill active when the occurrence started (request attributionSkill, else the task's skill). */
  skillName: string | null;
  /** How confidently requests are assigned to this step. */
  precision: Precision;
  /** Why precision is not exact, e.g. possible unmarked steps. */
  precisionNote: string | null;
  /** Declared steps that have no marker in this run and may have been executed inside this occurrence. */
  possibleUnmarkedStepIds: string[];
  /** True when a step id of this occurrence was already executed earlier in the task. */
  isRepeat: boolean;
  /** True when its declared index is lower than one already executed in the same skill run. */
  isOutOfOrder: boolean;
  /** True when a marker id is not declared by the skill's SKILL.md content. */
  isUndeclared: boolean;
  startedAt: IsoTimestamp;
  endedAt: IsoTimestamp;
  /** Main-thread requests in this occurrence (message ids). */
  messageIds: string[];
  /** Subagent runs spawned from this occurrence's tool calls. */
  agentIds: string[];
  /** Exact: provider-reported usage of every request made during the occurrence (main thread + its subagents). */
  requestUsage: TokenUsage;
  /** Estimated: context tokens caused by this occurrence (see docs/metrics.md, "Causal attribution"). */
  causalTokens: number;
}

/** Causal buckets that are not a step occurrence. */
export type CausalBucketKind =
  /** Context that existed before the task started (system prompt, tools, CLAUDE.md, earlier tasks). */
  | 'inherited_context'
  /** User prompt, injected skill instructions and attachments added at the start of the task. */
  | 'prompt_and_instructions'
  /** Context baseline after a compaction or rewind inside the task. */
  | 'context_rebase';

export interface CausalBucket {
  kind: CausalBucketKind;
  tokens: number;
}

export interface TaskModel {
  /** `${sessionKey}:${ordinal}` */
  id: string;
  sessionKey: string;
  ordinal: number;
  promptId: string | null;
  kind: 'prompt' | 'slash_command';
  title: string;
  startedAt: IsoTimestamp;
  endedAt: IsoTimestamp;
  durationMs: number;
  durationSource: 'reported' | 'derived';
  status: TaskStatus;
  models: string[];
  skillNames: string[];
  /** Declared steps per skill as injected in this task (from the transcript, not from disk). */
  skillDefinitions: Array<{ skillName: string; definitionSignature: string; declaredSteps: DeclaredStep[] }>;
  /** Declared step ids without any marker in this task (status "no marker", never "not executed"). */
  unmarkedDeclaredStepIds: Array<{ skillName: string; stepId: string }>;
  segmentation: 'markers' | 'inferred' | 'none';
  /** Exact: all requests of the task, main thread + subagents, each counted once. */
  usage: TokenUsage;
  usageByModel: Record<string, TokenUsage>;
  modelRequestCount: number;
  toolCallCount: number;
  agentRunCount: number;
  steps: StepOccurrence[];
  causalBuckets: CausalBucket[];
}

export interface ReconciliationModel {
  status: ReconciliationStatus;
  /** Sum of owned transcript requests (main + subagents), per model. Exact. */
  transcriptByModel: Record<string, TokenUsage>;
  /** Provider-reported totals per model, after fork adjustment / reconstruction. null when unavailable. */
  reportedByModel: Record<string, TokenUsage> | null;
  /** reported - transcript per model and category (clamped at 0). Unattributed auxiliary requests. */
  auxiliaryByModel: Record<string, TokenUsage>;
  note: string | null;
}

export interface SessionModel {
  /** `${provider}:${sessionId}` */
  key: string;
  provider: ProviderId;
  sessionId: string;
  title: string;
  titleSource: 'custom' | 'ai' | 'prompt' | 'fallback';
  projectPath: string | null;
  projectName: string | null;
  gitBranch: string | null;
  cliVersion: string | null;
  firstActivityAt: IsoTimestamp;
  lastActivityAt: IsoTimestamp;
  /** Sum of task durations (active time). */
  durationMs: number;
  /** Session this one was forked from, if detected. */
  forkedFromSessionId: string | null;
  /** Message ids inherited from the fork parent (not counted here). */
  inheritedMessageCount: number;
  models: string[];
  tasks: TaskModel[];
  /** Exact transcript usage of owned requests (sum of tasks + requests outside any task). */
  usage: TokenUsage;
  reconciliation: ReconciliationModel;
  modelRequestCount: number;
  toolCallCount: number;
  /** Requests sent (request_sent) without a response with usage. */
  requestsWithoutUsage: number;
}
