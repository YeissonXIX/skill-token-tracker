/**
 * Pure row -> read-model mapping and aggregation. No database access, no clock (except injectable `now`).
 */
import type { Precision, StepOccurrence, TokenUsage, ToolCallStatus } from '@/core/domain/types';
import { sumUsage, totalProcessedTokens } from '@/core/usage/token-usage';
import { num, numOrNull, rowToUsage, str, strOrNull, type Row } from '@/persistence/mappers';
import { aggregateKey, weakestPrecision } from './step-utils';
import type {
  AgentRunView,
  ModelRequestView,
  SessionListItem,
  StepAggregateView,
  StepView,
  TaskListItem,
  TimelineEvent,
  ToolCallView,
} from './types';

export const ACTIVE_WINDOW_MS = 5 * 60 * 1000;

export function isActive(lastActivityAt: string, now: Date = new Date()): boolean {
  const last = Date.parse(lastActivityAt);
  return Number.isFinite(last) && now.getTime() - last < ACTIVE_WINDOW_MS;
}

function parseStrings(json: string): string[] {
  const value: unknown = JSON.parse(json);
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export function rowToSessionListItem(row: Row, now: Date = new Date()): SessionListItem {
  const sessionId = str(row, 'session_id');
  const lastActivityAt = str(row, 'last_activity_at');
  return {
    sessionKey: str(row, 'session_key'),
    sessionId,
    title: str(row, 'title'),
    projectName: strOrNull(row, 'project_name'),
    provider: str(row, 'provider'),
    primaryModel: strOrNull(row, 'primary_model'),
    models: parseStrings(str(row, 'models_json')),
    createdAt: str(row, 'first_activity_at'),
    lastActivityAt,
    taskCount: num(row, 'task_count'),
    totalTokens: num(row, 'total_tokens'),
    auxiliaryTokens: num(row, 'auxiliary_tokens'),
    durationMs: num(row, 'duration_ms'),
    reconciliationStatus: str(row, 'reconciliation_status') as SessionListItem['reconciliationStatus'],
    isActive: isActive(lastActivityAt, now),
  };
}

export function rowToTaskListItem(row: Row): TaskListItem {
  return {
    taskId: str(row, 'task_id'),
    ordinal: num(row, 'ordinal'),
    title: str(row, 'title'),
    models: parseStrings(str(row, 'models_json')),
    skillNames: parseStrings(str(row, 'skill_names_json')),
    startedAt: str(row, 'started_at'),
    usage: rowToUsage(row),
    totalTokens: num(row, 'total_tokens'),
    durationMs: num(row, 'duration_ms'),
    durationSource: str(row, 'duration_source') as TaskListItem['durationSource'],
    toolCallCount: num(row, 'tool_call_count'),
    modelRequestCount: num(row, 'model_request_count'),
    status: str(row, 'status') as TaskListItem['status'],
    segmentation: str(row, 'segmentation') as TaskListItem['segmentation'],
  };
}

// ---------------------------------------------------------------------------
// Requests and tool calls
// ---------------------------------------------------------------------------

export function requestDurationMs(endedAt: string, sentAt: string | null): number | null {
  if (!sentAt) return null;
  const ms = Date.parse(endedAt) - Date.parse(sentAt);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export function toolCallDurationMs(at: string, resultAt: string | null): number | null {
  if (!resultAt) return null;
  const ms = Date.parse(resultAt) - Date.parse(at);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export function rowToToolCallView(row: Row): ToolCallView {
  const at = str(row, 'at');
  const resultAt = strOrNull(row, 'result_at');
  return {
    toolUseId: str(row, 'tool_use_id'),
    name: str(row, 'name'),
    label: strOrNull(row, 'label'),
    at,
    durationMs: toolCallDurationMs(at, resultAt),
    status: str(row, 'status') as ToolCallStatus,
    resultBytes: numOrNull(row, 'result_bytes'),
    spawnedAgentId: strOrNull(row, 'spawned_agent_id'),
  };
}

/** The time a tool result arrived, or null when still pending. */
export function toolResultAt(row: Row): string | null {
  return strOrNull(row, 'result_at');
}

export function rowToRequestView(
  row: Row,
  toolCalls: ToolCallView[],
  inheritedMessageIds: ReadonlySet<string>,
): ModelRequestView {
  const usage = rowToUsage(row);
  const messageId = str(row, 'message_id');
  return {
    messageId,
    agentId: strOrNull(row, 'agent_id'),
    model: str(row, 'model'),
    startedAt: str(row, 'started_at'),
    durationMs: requestDurationMs(str(row, 'ended_at'), strOrNull(row, 'sent_at')),
    usage,
    totalTokens: totalProcessedTokens(usage),
    stopReason: strOrNull(row, 'stop_reason'),
    skillName: strOrNull(row, 'skill_name'),
    stepMarkers: parseStrings(str(row, 'step_markers_json')),
    toolCalls,
    isInherited: inheritedMessageIds.has(messageId),
  };
}

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export interface AgentRunInfo {
  agentId: string;
  agentType: string | null;
  description: string | null;
  model: string | null;
  depth: number;
}

export function rowToAgentRunInfo(row: Row): AgentRunInfo {
  return {
    agentId: str(row, 'agent_id'),
    agentType: strOrNull(row, 'agent_type'),
    description: strOrNull(row, 'description'),
    model: strOrNull(row, 'model'),
    depth: num(row, 'depth'),
  };
}

/** Builds the view of one subagent run from its (already mapped) requests. Inherited requests are not counted. */
export function buildAgentRunView(info: AgentRunInfo | undefined, agentId: string, requests: ModelRequestView[]): AgentRunView {
  const counted = requests.filter((r) => !r.isInherited);
  const usage = sumUsage(counted.map((r) => r.usage));
  return {
    agentId,
    agentType: info?.agentType ?? null,
    description: info?.description ?? null,
    model: info?.model ?? requests[0]?.model ?? null,
    depth: info?.depth ?? 1,
    usage,
    totalTokens: totalProcessedTokens(usage),
    modelRequestCount: counted.length,
    requests,
  };
}

function subtract(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens - b.inputTokens,
    outputTokens: a.outputTokens - b.outputTokens,
    cacheReadTokens: a.cacheReadTokens - b.cacheReadTokens,
    cacheWrite5mTokens: a.cacheWrite5mTokens - b.cacheWrite5mTokens,
    cacheWrite1hTokens: a.cacheWrite1hTokens - b.cacheWrite1hTokens,
    thinkingTokens: a.thinkingTokens - b.thinkingTokens,
  };
}

/** Main thread first, then agents by descending tokens. Main = task usage - agents, so the rows sum exactly to the task. */
export function buildUsageByAgent(
  taskUsage: TokenUsage,
  mainModel: string | null,
  agents: readonly AgentRunView[],
): Array<{ agentKey: string; label: string; model: string | null; usage: TokenUsage; totalTokens: number }> {
  const agentUsage = sumUsage(agents.map((a) => a.usage));
  const mainUsage = subtract(taskUsage, agentUsage);
  const rows = [...agents]
    .sort((a, b) => b.totalTokens - a.totalTokens)
    .map((a) => ({
      agentKey: a.agentId,
      label: `${a.agentType ?? 'Subagent'}${a.description ? `: ${a.description}` : ''}`,
      model: a.model,
      usage: a.usage,
      totalTokens: a.totalTokens,
    }));
  return [
    { agentKey: 'main', label: 'Main thread', model: mainModel, usage: mainUsage, totalTokens: totalProcessedTokens(mainUsage) },
    ...rows,
  ];
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

export { aggregateKey, weakestPrecision };

export function buildStepAggregates(steps: readonly StepView[], taskTotalTokens: number): StepAggregateView[] {
  const groups = new Map<string, StepView[]>();
  for (const step of steps) {
    const key = aggregateKey(step.occurrence);
    const list = groups.get(key);
    if (list) list.push(step);
    else groups.set(key, [step]);
  }
  return [...groups.entries()].map(([key, list]) => {
    const first = (list[0] as StepView).occurrence;
    const totalTokens = list.reduce((sum, s) => sum + s.totalTokens, 0);
    return {
      key,
      label: first.label,
      skillName: first.skillName,
      occurrenceCount: list.length,
      totalTokens,
      causalTokens: list.reduce((sum, s) => sum + s.occurrence.causalTokens, 0),
      share: taskTotalTokens > 0 ? totalTokens / taskTotalTokens : 0,
      precision: weakestPrecision(list.map((s) => s.occurrence.precision)),
    };
  });
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

export interface TimelineInput {
  requests: Array<{ request: ModelRequestView; occurrenceId: string | null }>;
  toolCalls: Array<{ call: ToolCallView; resultAt: string | null; occurrenceId: string | null }>;
  agentRuns: Array<{ run: AgentRunView; occurrenceId: string | null }>;
  compactions: Array<{ at: string; trigger: string | null; preTokens: number | null; postTokens: number | null }>;
  interruptions: string[];
  apiErrors: Array<{ at: string; message: string | null }>;
}

const KIND_ORDER: Record<TimelineEvent['kind'], number> = {
  model_request: 0,
  tool_call: 1,
  subagent: 2,
  tool_result: 3,
  compaction: 4,
  interruption: 5,
  api_error: 6,
};

export function buildTimeline(input: TimelineInput): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  for (const { request, occurrenceId } of input.requests) {
    events.push({ kind: 'model_request', at: request.startedAt, request, stepOccurrenceId: occurrenceId });
  }
  for (const { call, resultAt, occurrenceId } of input.toolCalls) {
    events.push({ kind: 'tool_call', at: call.at, call, stepOccurrenceId: occurrenceId });
    if (resultAt) events.push({ kind: 'tool_result', at: resultAt, call, stepOccurrenceId: occurrenceId });
  }
  for (const { run, occurrenceId } of input.agentRuns) {
    const at = run.requests[0]?.startedAt;
    if (at) events.push({ kind: 'subagent', at, run, stepOccurrenceId: occurrenceId });
  }
  for (const c of input.compactions) events.push({ kind: 'compaction', ...c });
  for (const at of input.interruptions) events.push({ kind: 'interruption', at });
  for (const e of input.apiErrors) events.push({ kind: 'api_error', at: e.at, message: e.message });
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}
