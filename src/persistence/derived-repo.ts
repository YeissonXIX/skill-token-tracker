import type { DatabaseSync } from 'node:sqlite';
import type { SessionModel, TaskModel, TokenUsage } from '@/core/domain/types';
import { withTransaction } from './db';
import { usageToParams, type Params } from './mappers';

function totalProcessed(u: TokenUsage): number {
  return u.inputTokens + u.outputTokens + u.cacheReadTokens + u.cacheWrite5mTokens + u.cacheWrite1hTokens;
}

/** Model with the most total processed tokens in the session's owned transcript; ties by name. */
export function primaryModel(session: SessionModel): string | null {
  const entries = Object.entries(session.reconciliation.transcriptByModel);
  if (entries.length === 0) return session.models[0] ?? null;
  entries.sort((a, b) => totalProcessed(b[1]) - totalProcessed(a[1]) || a[0].localeCompare(b[0]));
  return entries[0]?.[0] ?? null;
}

export function auxiliaryTokens(session: SessionModel): number {
  return Object.values(session.reconciliation.auxiliaryByModel).reduce((sum, u) => sum + totalProcessed(u), 0);
}

export function sessionToParams(session: SessionModel, builtAt: string): Params {
  return {
    session_key: session.key,
    provider: session.provider,
    session_id: session.sessionId,
    title: session.title,
    title_source: session.titleSource,
    project_path: session.projectPath,
    project_name: session.projectName,
    git_branch: session.gitBranch,
    cli_version: session.cliVersion,
    first_activity_at: session.firstActivityAt,
    last_activity_at: session.lastActivityAt,
    duration_ms: session.durationMs,
    forked_from_session_id: session.forkedFromSessionId,
    inherited_message_count: session.inheritedMessageCount,
    models_json: JSON.stringify(session.models),
    primary_model: primaryModel(session),
    task_count: session.tasks.length,
    model_request_count: session.modelRequestCount,
    tool_call_count: session.toolCallCount,
    requests_without_usage: session.requestsWithoutUsage,
    ...usageToParams(session.usage),
    total_tokens: totalProcessed(session.usage),
    auxiliary_tokens: auxiliaryTokens(session),
    reconciliation_status: session.reconciliation.status,
    reconciliation_json: JSON.stringify(session.reconciliation),
    built_at: builtAt,
  };
}

export function taskToParams(task: TaskModel): Params {
  const detail = {
    skillDefinitions: task.skillDefinitions,
    unmarkedDeclaredStepIds: task.unmarkedDeclaredStepIds,
    usageByModel: task.usageByModel,
    steps: task.steps,
    causalBuckets: task.causalBuckets,
  };
  return {
    task_id: task.id,
    session_key: task.sessionKey,
    ordinal: task.ordinal,
    prompt_id: task.promptId,
    kind: task.kind,
    title: task.title,
    started_at: task.startedAt,
    ended_at: task.endedAt,
    duration_ms: task.durationMs,
    duration_source: task.durationSource,
    status: task.status,
    models_json: JSON.stringify(task.models),
    skill_names_json: JSON.stringify(task.skillNames),
    segmentation: task.segmentation,
    model_request_count: task.modelRequestCount,
    tool_call_count: task.toolCallCount,
    agent_run_count: task.agentRunCount,
    ...usageToParams(task.usage),
    total_tokens: totalProcessed(task.usage),
    detail_json: JSON.stringify(detail),
  };
}

/** Replaces the `sessions` row and all `tasks` rows of one session in a single transaction. */
export function writeDerivedSession(db: DatabaseSync, session: SessionModel, builtAt: string): void {
  withTransaction(db, () => {
    // session_id is UNIQUE, so a stale row under another key would also block the insert.
    db.prepare('DELETE FROM tasks WHERE session_key IN (SELECT session_key FROM sessions WHERE session_id = ?)').run(session.sessionId);
    db.prepare('DELETE FROM sessions WHERE session_id = ?').run(session.sessionId);
    db.prepare(`
      INSERT INTO sessions (
        session_key, provider, session_id, title, title_source, project_path, project_name, git_branch, cli_version,
        first_activity_at, last_activity_at, duration_ms, forked_from_session_id, inherited_message_count, models_json,
        primary_model, task_count, model_request_count, tool_call_count, requests_without_usage,
        input_tokens, output_tokens, cache_read_tokens, cache_write_5m_tokens, cache_write_1h_tokens, thinking_tokens,
        total_tokens, auxiliary_tokens, reconciliation_status, reconciliation_json, built_at
      ) VALUES (
        :session_key, :provider, :session_id, :title, :title_source, :project_path, :project_name, :git_branch, :cli_version,
        :first_activity_at, :last_activity_at, :duration_ms, :forked_from_session_id, :inherited_message_count, :models_json,
        :primary_model, :task_count, :model_request_count, :tool_call_count, :requests_without_usage,
        :input_tokens, :output_tokens, :cache_read_tokens, :cache_write_5m_tokens, :cache_write_1h_tokens, :thinking_tokens,
        :total_tokens, :auxiliary_tokens, :reconciliation_status, :reconciliation_json, :built_at
      )`).run(sessionToParams(session, builtAt));
    const insertTask = db.prepare(`
      INSERT INTO tasks (
        task_id, session_key, ordinal, prompt_id, kind, title, started_at, ended_at, duration_ms, duration_source, status,
        models_json, skill_names_json, segmentation, model_request_count, tool_call_count, agent_run_count,
        input_tokens, output_tokens, cache_read_tokens, cache_write_5m_tokens, cache_write_1h_tokens, thinking_tokens,
        total_tokens, detail_json
      ) VALUES (
        :task_id, :session_key, :ordinal, :prompt_id, :kind, :title, :started_at, :ended_at, :duration_ms, :duration_source, :status,
        :models_json, :skill_names_json, :segmentation, :model_request_count, :tool_call_count, :agent_run_count,
        :input_tokens, :output_tokens, :cache_read_tokens, :cache_write_5m_tokens, :cache_write_1h_tokens, :thinking_tokens,
        :total_tokens, :detail_json
      )`);
    for (const task of session.tasks) insertTask.run(taskToParams(task));
  });
}
