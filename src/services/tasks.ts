import type { DatabaseSync } from 'node:sqlite';
import type { CausalBucket, StepOccurrence, TaskModel } from '@/core/domain/types';
import { totalProcessedTokens } from '@/core/usage/token-usage';
import { getDb } from '@/persistence/db';
import { num, rowToUsage, str, strOrNull, type Row } from '@/persistence/mappers';
import { querySessionRow, queryTaskRow } from '@/persistence/read/sessions';
import {
  queryAgentRuns,
  queryInterruptsInRange,
  queryMainRequestsInRange,
  queryMessageIdsInSession,
  queryRequestsByAgentIds,
  queryRequestsByMessageIds,
  querySessionEventsInRange,
  queryToolCallsByMessageIds,
} from '@/persistence/read/task-detail';
import {
  buildAgentRunView,
  buildStepAggregates,
  buildTimeline,
  buildUsageByAgent,
  rowToAgentRunInfo,
  rowToRequestView,
  rowToToolCallView,
  toolResultAt,
  type AgentRunInfo,
} from './mapping';
import type { AgentRunView, ModelRequestView, StepView, TaskDetail, ToolCallView } from './types';

type StoredDetail = Pick<
  TaskModel,
  'skillDefinitions' | 'unmarkedDeclaredStepIds' | 'usageByModel' | 'steps' | 'causalBuckets'
>;

/** Accepts the full task id (`sessionKey:ordinal`) or just the ordinal. */
export function resolveTaskId(sessionKey: string, taskId: string): string {
  return /^\d+$/.test(taskId) ? `${sessionKey}:${taskId}` : taskId;
}

export function getTaskDetail(sessionKey: string, taskId: string, db: DatabaseSync = getDb()): TaskDetail | null {
  const taskRow = queryTaskRow(db, resolveTaskId(sessionKey, taskId));
  const sessionRow = querySessionRow(db, sessionKey);
  if (!taskRow || !sessionRow || str(taskRow, 'session_key') !== sessionKey) return null;

  const sessionId = str(sessionRow, 'session_id');
  const parentSessionId = strOrNull(sessionRow, 'forked_from_session_id');
  const detail = JSON.parse(str(taskRow, 'detail_json')) as StoredDetail;
  const occurrences: StepOccurrence[] = detail.steps;
  const usage = rowToUsage(taskRow);
  const totalTokens = totalProcessedTokens(usage);
  const startedAt = str(taskRow, 'started_at');
  const endedAt = str(taskRow, 'ended_at');

  // Raw rows
  const mainMessageIds = occurrences.flatMap((o) => o.messageIds);
  const agentIds = [...new Set(occurrences.flatMap((o) => o.agentIds))];
  const mainRows = queryRequestsByMessageIds(db, sessionId, mainMessageIds);
  const agentRows = queryRequestsByAgentIds(db, sessionId, agentIds);
  const toolRows = queryToolCallsByMessageIds(db, sessionId, [...mainRows, ...agentRows].map((r) => str(r, 'message_id')));
  const agentInfo = new Map<string, AgentRunInfo>(
    queryAgentRuns(db, sessionId, agentIds).map((r) => [str(r, 'agent_id'), rowToAgentRunInfo(r)]),
  );

  // Fork inheritance: shown, never counted.
  const inheritedIds = parentSessionId
    ? queryMessageIdsInSession(db, parentSessionId, [...mainRows, ...agentRows].map((r) => str(r, 'message_id')))
    : new Set<string>();
  const ownedMain = new Set(mainMessageIds);
  const inheritedInRange: Row[] = parentSessionId
    ? queryMainRequestsInRange(db, sessionId, startedAt, endedAt).filter((r) => !ownedMain.has(str(r, 'message_id')))
    : [];
  const inheritedRangeIds = parentSessionId
    ? queryMessageIdsInSession(db, parentSessionId, inheritedInRange.map((r) => str(r, 'message_id')))
    : new Set<string>();

  const callsByMessage = new Map<string, ToolCallView[]>();
  const toolViewById = new Map<string, ToolCallView>();
  for (const row of toolRows) {
    const view = rowToToolCallView(row);
    toolViewById.set(view.toolUseId, view);
    const list = callsByMessage.get(str(row, 'message_id'));
    if (list) list.push(view);
    else callsByMessage.set(str(row, 'message_id'), [view]);
  }
  const toRequestView = (row: Row, inherited: ReadonlySet<string>): ModelRequestView =>
    rowToRequestView(row, callsByMessage.get(str(row, 'message_id')) ?? [], inherited);

  const mainViewById = new Map(mainRows.map((r) => [str(r, 'message_id'), toRequestView(r, inheritedIds)]));
  const agentViewsById = new Map<string, ModelRequestView[]>();
  for (const row of agentRows) {
    const id = str(row, 'agent_id');
    const list = agentViewsById.get(id);
    const view = toRequestView(row, inheritedIds);
    if (list) list.push(view);
    else agentViewsById.set(id, [view]);
  }
  const agentRunViews = new Map<string, AgentRunView>(
    agentIds.map((id) => [id, buildAgentRunView(agentInfo.get(id), id, agentViewsById.get(id) ?? [])]),
  );

  // Steps: totals come from the stored requestUsage, never from re-summing rows.
  const steps: StepView[] = occurrences.map((occurrence) => {
    const total = totalProcessedTokens(occurrence.requestUsage);
    return {
      occurrence,
      totalTokens: total,
      share: totalTokens > 0 ? total / totalTokens : 0,
      requests: occurrence.messageIds.flatMap((id) => {
        const view = mainViewById.get(id);
        return view ? [view] : [];
      }),
      agentRuns: occurrence.agentIds.flatMap((id) => {
        const run = agentRunViews.get(id);
        return run ? [run] : [];
      }),
    };
  });

  // Occurrence lookup for the timeline.
  const occurrenceOfMessage = new Map<string, string>();
  const occurrenceOfAgent = new Map<string, string>();
  for (const o of occurrences) {
    for (const id of o.messageIds) occurrenceOfMessage.set(id, o.id);
    for (const id of o.agentIds) occurrenceOfAgent.set(id, o.id);
  }

  const mainViews = [...mainViewById.values()];
  const inheritedViews = inheritedInRange.map((r) => toRequestView(r, inheritedRangeIds));
  const mainToolCalls = toolRows.filter((r) => mainViewById.has(str(r, 'message_id')));

  const events = querySessionEventsInRange(db, sessionId, startedAt, endedAt);
  const timeline = buildTimeline({
    requests: [...mainViews, ...inheritedViews].map((request) => ({
      request,
      occurrenceId: occurrenceOfMessage.get(request.messageId) ?? null,
    })),
    toolCalls: mainToolCalls.map((row) => ({
      call: toolViewById.get(str(row, 'tool_use_id')) as ToolCallView,
      resultAt: toolResultAt(row),
      occurrenceId: occurrenceOfMessage.get(str(row, 'message_id')) ?? null,
    })),
    agentRuns: [...agentRunViews.values()].map((run) => ({
      run,
      occurrenceId: occurrenceOfAgent.get(run.agentId) ?? null,
    })),
    compactions: events
      .filter((e) => str(e, 'kind') === 'compaction')
      .map((e) => {
        const p = JSON.parse(str(e, 'payload_json')) as Record<string, unknown>;
        return {
          at: str(e, 'at'),
          trigger: typeof p.trigger === 'string' ? p.trigger : null,
          preTokens: typeof p.preTokens === 'number' ? p.preTokens : null,
          postTokens: typeof p.postTokens === 'number' ? p.postTokens : null,
        };
      }),
    interruptions: queryInterruptsInRange(db, sessionId, startedAt, endedAt).map((r) => str(r, 'at')),
    apiErrors: events
      .filter((e) => str(e, 'kind') === 'api_error')
      .map((e) => {
        const p = JSON.parse(str(e, 'payload_json')) as Record<string, unknown>;
        return { at: str(e, 'at'), message: typeof p.message === 'string' ? p.message : null };
      }),
  });

  const models = JSON.parse(str(taskRow, 'models_json')) as string[];
  const causalBuckets: CausalBucket[] = detail.causalBuckets;
  return {
    sessionKey,
    sessionTitle: str(sessionRow, 'title'),
    taskId: str(taskRow, 'task_id'),
    ordinal: num(taskRow, 'ordinal'),
    title: str(taskRow, 'title'),
    status: str(taskRow, 'status') as TaskDetail['status'],
    startedAt,
    durationMs: num(taskRow, 'duration_ms'),
    durationSource: str(taskRow, 'duration_source') as TaskDetail['durationSource'],
    models,
    skillNames: JSON.parse(str(taskRow, 'skill_names_json')) as string[],
    skillDefinitions: detail.skillDefinitions,
    unmarkedDeclaredStepIds: detail.unmarkedDeclaredStepIds,
    segmentation: str(taskRow, 'segmentation') as TaskDetail['segmentation'],
    usage,
    totalTokens,
    usageByModel: detail.usageByModel,
    usageByAgent: buildUsageByAgent(usage, models[0] ?? null, [...agentRunViews.values()]),
    toolCallCount: num(taskRow, 'tool_call_count'),
    modelRequestCount: num(taskRow, 'model_request_count'),
    steps,
    stepAggregates: buildStepAggregates(steps, totalTokens),
    causalBuckets,
    timeline,
    sessionReconciliationStatus: str(sessionRow, 'reconciliation_status') as TaskDetail['sessionReconciliationStatus'],
  };
}
