/**
 * Pure mapping between normalized records and SQLite rows.
 * No database access here: repositories bind the params and read the rows.
 */
import type { SQLInputValue, SQLOutputValue } from 'node:sqlite';
import type {
  AgentRunRecord,
  DeclaredStep,
  ModelRequestRecord,
  ProviderId,
  ProviderReportRecord,
  RequestSentRecord,
  SessionEventRecord,
  SessionMetaRecord,
  TokenUsage,
  ToolCallRecord,
  ToolResultRecord,
  UserTurnRecord,
} from '@/core/domain/types';

export type Row = Record<string, SQLOutputValue>;
export type Params = Record<string, SQLInputValue>;

// ---------------------------------------------------------------------------
// Typed column access
// ---------------------------------------------------------------------------

export function str(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error(`Column ${key} is not a string`);
  return value;
}

export function strOrNull(row: Row, key: string): string | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new Error(`Column ${key} is not a string`);
  return value;
}

export function num(row: Row, key: string): number {
  const value = row[key];
  if (typeof value === 'bigint') return Number(value);
  if (typeof value !== 'number') throw new Error(`Column ${key} is not a number`);
  return value;
}

export function numOrNull(row: Row, key: string): number | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  return num(row, key);
}

function provider(row: Row): ProviderId {
  return str(row, 'provider') as ProviderId;
}

function parseJson<T>(text: string): T {
  return JSON.parse(text) as T;
}

// ---------------------------------------------------------------------------
// Token usage columns (shared by several tables)
// ---------------------------------------------------------------------------

export function usageToParams(usage: TokenUsage): Params {
  return {
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    cache_read_tokens: usage.cacheReadTokens,
    cache_write_5m_tokens: usage.cacheWrite5mTokens,
    cache_write_1h_tokens: usage.cacheWrite1hTokens,
    thinking_tokens: usage.thinkingTokens,
  };
}

export function rowToUsage(row: Row): TokenUsage {
  return {
    inputTokens: num(row, 'input_tokens'),
    outputTokens: num(row, 'output_tokens'),
    cacheReadTokens: num(row, 'cache_read_tokens'),
    cacheWrite5mTokens: num(row, 'cache_write_5m_tokens'),
    cacheWrite1hTokens: num(row, 'cache_write_1h_tokens'),
    thinkingTokens: num(row, 'thinking_tokens'),
  };
}

// ---------------------------------------------------------------------------
// model_requests
// ---------------------------------------------------------------------------

export function modelRequestToParams(r: ModelRequestRecord): Params {
  return {
    session_id: r.sessionId,
    message_id: r.messageId,
    provider: r.provider,
    request_id: r.requestId,
    request_ref: r.requestRef,
    agent_id: r.agentId,
    started_at: r.startedAt,
    ended_at: r.endedAt,
    file_key: r.position.fileKey,
    line: r.position.line,
    model: r.model,
    ...usageToParams(r.usage),
    usage_source: r.usageSource,
    stop_reason: r.stopReason,
    skill_name: r.skillName,
    step_markers_json: JSON.stringify(r.stepMarkers),
    narration_preview: r.narrationPreview,
    tool_use_ids_json: JSON.stringify(r.toolUseIds),
  };
}

export function rowToModelRequest(row: Row): ModelRequestRecord {
  return {
    kind: 'model_request',
    provider: provider(row),
    messageId: str(row, 'message_id'),
    requestId: strOrNull(row, 'request_id'),
    sessionId: str(row, 'session_id'),
    agentId: strOrNull(row, 'agent_id'),
    startedAt: str(row, 'started_at'),
    endedAt: str(row, 'ended_at'),
    requestRef: strOrNull(row, 'request_ref'),
    position: { fileKey: str(row, 'file_key'), line: num(row, 'line') },
    model: str(row, 'model'),
    usage: rowToUsage(row),
    usageSource: str(row, 'usage_source') === 'iterations' ? 'iterations' : 'top_level',
    stopReason: strOrNull(row, 'stop_reason'),
    skillName: strOrNull(row, 'skill_name'),
    stepMarkers: parseJson<string[]>(str(row, 'step_markers_json')),
    narrationPreview: strOrNull(row, 'narration_preview'),
    toolUseIds: parseJson<string[]>(str(row, 'tool_use_ids_json')),
  };
}

// ---------------------------------------------------------------------------
// user_turns
// ---------------------------------------------------------------------------

export function userTurnToParams(r: UserTurnRecord): Params {
  return {
    session_id: r.sessionId,
    uuid: r.uuid,
    provider: r.provider,
    prompt_id: r.promptId,
    agent_id: r.agentId,
    at: r.at,
    file_key: r.position.fileKey,
    line: r.position.line,
    turn_kind: r.turnKind,
    text_preview: r.textPreview,
    command_name: r.commandName,
    skill_name: r.skill?.name ?? null,
    skill_source_tool_use_id: r.skill?.sourceToolUseId ?? null,
    declared_steps_json: r.skill ? JSON.stringify(r.skill.declaredSteps) : null,
    definition_signature: r.skill?.definitionSignature ?? null,
  };
}

export function rowToUserTurn(row: Row): UserTurnRecord {
  const skillName = strOrNull(row, 'skill_name');
  const stepsJson = strOrNull(row, 'declared_steps_json');
  return {
    kind: 'user_turn',
    provider: provider(row),
    uuid: str(row, 'uuid'),
    sessionId: str(row, 'session_id'),
    promptId: strOrNull(row, 'prompt_id'),
    agentId: strOrNull(row, 'agent_id'),
    at: str(row, 'at'),
    position: { fileKey: str(row, 'file_key'), line: num(row, 'line') },
    turnKind: str(row, 'turn_kind') as UserTurnRecord['turnKind'],
    textPreview: strOrNull(row, 'text_preview'),
    commandName: strOrNull(row, 'command_name'),
    skill:
      skillName === null
        ? null
        : {
            name: skillName,
            sourceToolUseId: strOrNull(row, 'skill_source_tool_use_id'),
            declaredSteps: stepsJson ? parseJson<DeclaredStep[]>(stepsJson) : [],
            definitionSignature: strOrNull(row, 'definition_signature') ?? '',
          },
  };
}

// ---------------------------------------------------------------------------
// tool_calls (a call and its result share one row)
// ---------------------------------------------------------------------------

export function toolCallToParams(r: ToolCallRecord): Params {
  return {
    session_id: r.sessionId,
    tool_use_id: r.toolUseId,
    provider: r.provider,
    message_id: r.messageId,
    agent_id: r.agentId,
    name: r.name,
    label: r.label,
    at: r.at,
  };
}

/** Result params; the row may not exist yet, so call-only NOT NULL columns get placeholders. */
export function toolResultToParams(r: ToolResultRecord): Params {
  return {
    session_id: r.sessionId,
    tool_use_id: r.toolUseId,
    provider: r.provider,
    agent_id: r.agentId,
    at: r.at,
    result_at: r.at,
    status: r.status,
    result_bytes: r.resultBytes,
    spawned_agent_id: r.spawnedAgentId,
  };
}

/** Rows created by a result that arrived before its call have an empty name and are not calls yet. */
export function rowIsCall(row: Row): boolean {
  return str(row, 'name') !== '';
}

export function rowToToolCall(row: Row): ToolCallRecord {
  return {
    kind: 'tool_call',
    provider: provider(row),
    toolUseId: str(row, 'tool_use_id'),
    messageId: str(row, 'message_id'),
    sessionId: str(row, 'session_id'),
    agentId: strOrNull(row, 'agent_id'),
    name: str(row, 'name'),
    label: strOrNull(row, 'label'),
    at: str(row, 'at'),
  };
}

/**
 * The schema stores no result position. We use the position of the request that emitted the call
 * (columns `req_file_key` / `req_line` joined by the loader) as the closest stable approximation.
 */
export function rowToToolResult(row: Row): ToolResultRecord | null {
  const resultAt = strOrNull(row, 'result_at');
  if (resultAt === null) return null;
  return {
    kind: 'tool_result',
    provider: provider(row),
    toolUseId: str(row, 'tool_use_id'),
    sessionId: str(row, 'session_id'),
    agentId: strOrNull(row, 'agent_id'),
    at: resultAt,
    position: { fileKey: strOrNull(row, 'req_file_key') ?? '', line: numOrNull(row, 'req_line') ?? 0 },
    status: str(row, 'status') as ToolResultRecord['status'],
    resultBytes: numOrNull(row, 'result_bytes') ?? 0,
    spawnedAgentId: strOrNull(row, 'spawned_agent_id'),
  };
}

// ---------------------------------------------------------------------------
// agent_runs, requests_sent
// ---------------------------------------------------------------------------

export function agentRunToParams(r: AgentRunRecord): Params {
  return {
    session_id: r.sessionId,
    agent_id: r.agentId,
    provider: r.provider,
    parent_tool_use_id: r.parentToolUseId,
    agent_type: r.agentType,
    description: r.description,
    model: r.model,
    depth: r.depth,
  };
}

export function rowToAgentRun(row: Row): AgentRunRecord {
  return {
    kind: 'agent_run',
    provider: provider(row),
    agentId: str(row, 'agent_id'),
    sessionId: str(row, 'session_id'),
    parentToolUseId: strOrNull(row, 'parent_tool_use_id'),
    agentType: strOrNull(row, 'agent_type'),
    description: strOrNull(row, 'description'),
    model: strOrNull(row, 'model'),
    depth: num(row, 'depth'),
  };
}

export function requestSentToParams(r: RequestSentRecord): Params {
  return {
    session_id: r.sessionId,
    request_ref: r.requestRef,
    provider: r.provider,
    agent_id: r.agentId,
    at: r.at,
    model: r.model,
  };
}

export function rowToRequestSent(row: Row): RequestSentRecord {
  return {
    kind: 'request_sent',
    provider: provider(row),
    requestRef: str(row, 'request_ref'),
    sessionId: str(row, 'session_id'),
    agentId: strOrNull(row, 'agent_id'),
    at: str(row, 'at'),
    model: strOrNull(row, 'model'),
  };
}

// ---------------------------------------------------------------------------
// session_events, provider_reports, session_meta
// ---------------------------------------------------------------------------

export function sessionEventToParams(r: SessionEventRecord): Params {
  let payload: Record<string, string | number | null>;
  switch (r.kind) {
    case 'turn_duration':
      payload = { durationMs: r.durationMs };
      break;
    case 'compaction':
      payload = { trigger: r.trigger, preTokens: r.preTokens, postTokens: r.postTokens };
      break;
    case 'api_error':
      payload = { message: r.message };
      break;
  }
  return {
    session_id: r.sessionId,
    file_key: r.position.fileKey,
    line: r.position.line,
    provider: r.provider,
    kind: r.kind,
    at: r.at,
    payload_json: JSON.stringify(payload),
  };
}

export function rowToSessionEvent(row: Row): SessionEventRecord {
  const base = {
    provider: provider(row),
    sessionId: str(row, 'session_id'),
    at: str(row, 'at'),
    position: { fileKey: str(row, 'file_key'), line: num(row, 'line') },
  };
  const payload = parseJson<Record<string, string | number | null>>(str(row, 'payload_json'));
  const kind = str(row, 'kind');
  if (kind === 'turn_duration') {
    return { kind, ...base, durationMs: Number(payload.durationMs ?? 0) };
  }
  if (kind === 'compaction') {
    return {
      kind,
      ...base,
      trigger: typeof payload.trigger === 'string' ? payload.trigger : null,
      preTokens: typeof payload.preTokens === 'number' ? payload.preTokens : null,
      postTokens: typeof payload.postTokens === 'number' ? payload.postTokens : null,
    };
  }
  if (kind === 'api_error') {
    return { kind, ...base, message: typeof payload.message === 'string' ? payload.message : null };
  }
  throw new Error(`Unknown session event kind: ${kind}`);
}

export function providerReportToParams(r: ProviderReportRecord): Params {
  return {
    session_id: r.sessionId,
    file_key: r.position.fileKey,
    line: r.position.line,
    provider: r.provider,
    by_model_json: JSON.stringify(r.byModel),
  };
}

export function rowToProviderReport(row: Row): ProviderReportRecord {
  return {
    kind: 'provider_report',
    provider: provider(row),
    sessionId: str(row, 'session_id'),
    position: { fileKey: str(row, 'file_key'), line: num(row, 'line') },
    byModel: parseJson<Record<string, TokenUsage>>(str(row, 'by_model_json')),
  };
}

export interface SessionMetaRow {
  title: string | null;
  titleSource: 'custom' | 'ai' | null;
  cwd: string | null;
  gitBranch: string | null;
  cliVersion: string | null;
  updatedLine: number;
}

export function rowToSessionMetaRow(row: Row): SessionMetaRow {
  const source = strOrNull(row, 'title_source');
  return {
    title: strOrNull(row, 'title'),
    titleSource: source === 'custom' || source === 'ai' ? source : null,
    cwd: strOrNull(row, 'cwd'),
    gitBranch: strOrNull(row, 'git_branch'),
    cliVersion: strOrNull(row, 'cli_version'),
    updatedLine: num(row, 'updated_line'),
  };
}

/**
 * Merges an incoming session_meta record into the stored row: every field keeps the latest
 * non-null value by line (the schema stores one `updated_line` for the row, so a field that is
 * null in the newer record is filled from the older one and the reverse). Title and its source
 * move together. Pure and idempotent.
 */
export function mergeSessionMeta(existing: SessionMetaRow | null, incoming: SessionMetaRecord): SessionMetaRow {
  const incomingRow: SessionMetaRow = {
    title: incoming.title,
    titleSource: incoming.titleSource,
    cwd: incoming.cwd,
    gitBranch: incoming.gitBranch,
    cliVersion: incoming.cliVersion,
    updatedLine: incoming.position.line,
  };
  if (!existing) return incomingRow;
  const incomingIsNewer = incomingRow.updatedLine >= existing.updatedLine;
  const [newer, older] = incomingIsNewer ? [incomingRow, existing] : [existing, incomingRow];
  const titleFrom = newer.title !== null ? newer : older;
  return {
    title: titleFrom.title,
    titleSource: titleFrom.titleSource,
    cwd: newer.cwd ?? older.cwd,
    gitBranch: newer.gitBranch ?? older.gitBranch,
    cliVersion: newer.cliVersion ?? older.cliVersion,
    updatedLine: Math.max(existing.updatedLine, incomingRow.updatedLine),
  };
}

export function rowToSessionMeta(row: Row, fileKey: string): SessionMetaRecord {
  const meta = rowToSessionMetaRow(row);
  return {
    kind: 'session_meta',
    provider: provider(row),
    sessionId: str(row, 'session_id'),
    position: { fileKey, line: meta.updatedLine },
    title: meta.title,
    titleSource: meta.titleSource,
    cwd: meta.cwd,
    gitBranch: meta.gitBranch,
    cliVersion: meta.cliVersion,
  };
}
