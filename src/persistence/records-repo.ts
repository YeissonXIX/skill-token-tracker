import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { ModelRequestRecord, NormalizedRecord } from '@/core/domain/types';
import {
  agentRunToParams,
  mergeSessionMeta,
  modelRequestToParams,
  providerReportToParams,
  requestSentToParams,
  rowToModelRequest,
  rowToSessionMetaRow,
  sessionEventToParams,
  toolCallToParams,
  toolResultToParams,
  userTurnToParams,
} from './mappers';

export type MergeModelRequest = (existing: ModelRequestRecord, incoming: ModelRequestRecord) => ModelRequestRecord;

export interface RecordWriter {
  /** Upserts records. Call inside a transaction owned by the caller. */
  write(records: NormalizedRecord[]): void;
}

/**
 * Prepares the upsert statements once; every write is idempotent on natural keys.
 * `merge` is core's `mergeModelRequest`, injected so this layer stays free of core internals.
 */
export function createRecordWriter(db: DatabaseSync, merge: MergeModelRequest): RecordWriter {
  const selectModelRequest = db.prepare('SELECT * FROM model_requests WHERE session_id = :session_id AND message_id = :message_id');
  const upsertModelRequest = db.prepare(`
    INSERT OR REPLACE INTO model_requests (
      session_id, message_id, provider, request_id, request_ref, agent_id, started_at, ended_at, file_key, line, model,
      input_tokens, output_tokens, cache_read_tokens, cache_write_5m_tokens, cache_write_1h_tokens, thinking_tokens,
      usage_source, stop_reason, skill_name, step_markers_json, narration_preview, tool_use_ids_json
    ) VALUES (
      :session_id, :message_id, :provider, :request_id, :request_ref, :agent_id, :started_at, :ended_at, :file_key, :line, :model,
      :input_tokens, :output_tokens, :cache_read_tokens, :cache_write_5m_tokens, :cache_write_1h_tokens, :thinking_tokens,
      :usage_source, :stop_reason, :skill_name, :step_markers_json, :narration_preview, :tool_use_ids_json
    )`);
  const upsertUserTurn = db.prepare(`
    INSERT OR REPLACE INTO user_turns (
      session_id, uuid, provider, prompt_id, agent_id, at, file_key, line, turn_kind, text_preview, command_name,
      skill_name, skill_source_tool_use_id, declared_steps_json, definition_signature
    ) VALUES (
      :session_id, :uuid, :provider, :prompt_id, :agent_id, :at, :file_key, :line, :turn_kind, :text_preview, :command_name,
      :skill_name, :skill_source_tool_use_id, :declared_steps_json, :definition_signature
    )`);
  const upsertToolCall = db.prepare(`
    INSERT INTO tool_calls (session_id, tool_use_id, provider, message_id, agent_id, name, label, at)
    VALUES (:session_id, :tool_use_id, :provider, :message_id, :agent_id, :name, :label, :at)
    ON CONFLICT (session_id, tool_use_id) DO UPDATE SET
      provider = excluded.provider, message_id = excluded.message_id, agent_id = excluded.agent_id,
      name = excluded.name, label = excluded.label, at = excluded.at`);
  // A result may arrive before its call (files ingested in any order): create a placeholder
  // row (empty name) that the call upsert completes later. Readers ignore rows with an empty name.
  const upsertToolResult = db.prepare(`
    INSERT INTO tool_calls (session_id, tool_use_id, provider, message_id, agent_id, name, at, result_at, status, result_bytes, spawned_agent_id)
    VALUES (:session_id, :tool_use_id, :provider, '', :agent_id, '', :at, :result_at, :status, :result_bytes, :spawned_agent_id)
    ON CONFLICT (session_id, tool_use_id) DO UPDATE SET
      result_at = excluded.result_at, status = excluded.status,
      result_bytes = excluded.result_bytes, spawned_agent_id = excluded.spawned_agent_id`);
  const selectAgentRun = db.prepare('SELECT * FROM agent_runs WHERE session_id = :session_id AND agent_id = :agent_id');
  const upsertAgentRun = db.prepare(`
    INSERT OR REPLACE INTO agent_runs (session_id, agent_id, provider, parent_tool_use_id, agent_type, description, model, depth)
    VALUES (:session_id, :agent_id, :provider, :parent_tool_use_id, :agent_type, :description, :model, :depth)`);
  const upsertRequestSent = db.prepare(`
    INSERT OR REPLACE INTO requests_sent (session_id, request_ref, provider, agent_id, at, model)
    VALUES (:session_id, :request_ref, :provider, :agent_id, :at, :model)`);
  const upsertEvent = db.prepare(`
    INSERT OR REPLACE INTO session_events (session_id, file_key, line, provider, kind, at, payload_json)
    VALUES (:session_id, :file_key, :line, :provider, :kind, :at, :payload_json)`);
  const upsertReport = db.prepare(`
    INSERT OR REPLACE INTO provider_reports (session_id, file_key, line, provider, by_model_json)
    VALUES (:session_id, :file_key, :line, :provider, :by_model_json)`);
  const selectMeta = db.prepare('SELECT * FROM session_meta WHERE session_id = :session_id');
  const upsertMeta = db.prepare(`
    INSERT OR REPLACE INTO session_meta (session_id, provider, title, title_source, cwd, git_branch, cli_version, updated_line)
    VALUES (:session_id, :provider, :title, :title_source, :cwd, :git_branch, :cli_version, :updated_line)`);

  function run(statement: StatementSync, params: Parameters<StatementSync['run']>[0]): void {
    statement.run(params);
  }

  function writeOne(record: NormalizedRecord): void {
    switch (record.kind) {
      case 'model_request': {
        const stored = selectModelRequest.get({ session_id: record.sessionId, message_id: record.messageId });
        const merged = stored ? merge(rowToModelRequest(stored), record) : record;
        run(upsertModelRequest, modelRequestToParams(merged));
        return;
      }
      case 'user_turn':
        return run(upsertUserTurn, userTurnToParams(record));
      case 'tool_call':
        return run(upsertToolCall, toolCallToParams(record));
      case 'tool_result':
        return run(upsertToolResult, toolResultToParams(record));
      case 'agent_run': {
        const stored = selectAgentRun.get({ session_id: record.sessionId, agent_id: record.agentId });
        const params = agentRunToParams(record);
        if (stored) {
          // Sidecar and transcript each know part of the run: keep known values, never erase them.
          for (const key of ['parent_tool_use_id', 'agent_type', 'description', 'model'] as const) {
            if (params[key] === null) params[key] = stored[key] ?? null;
          }
        }
        return run(upsertAgentRun, params);
      }
      case 'request_sent':
        return run(upsertRequestSent, requestSentToParams(record));
      case 'turn_duration':
      case 'compaction':
      case 'api_error':
        return run(upsertEvent, sessionEventToParams(record));
      case 'provider_report':
        return run(upsertReport, providerReportToParams(record));
      case 'session_meta': {
        const stored = selectMeta.get({ session_id: record.sessionId });
        const merged = mergeSessionMeta(stored ? rowToSessionMetaRow(stored) : null, record);
        return run(upsertMeta, {
          session_id: record.sessionId,
          provider: record.provider,
          title: merged.title,
          title_source: merged.titleSource,
          cwd: merged.cwd,
          git_branch: merged.gitBranch,
          cli_version: merged.cliVersion,
          updated_line: merged.updatedLine,
        });
      }
    }
  }

  return {
    write(records) {
      for (const record of records) writeOne(record);
    },
  };
}

/** Invalidates this file's previous parse before an atomic full replacement. Missing files
 * are never passed here: their historical data remains available. */
export function clearSourceRecords(db: DatabaseSync, fileKey: string, sessionId: string, role: 'main' | 'subagent', agentId: string | null): void {
  db.prepare(`DELETE FROM tool_calls WHERE (session_id, message_id) IN
    (SELECT session_id, message_id FROM model_requests WHERE file_key = ?)`).run(fileKey);
  for (const table of ['model_requests', 'user_turns', 'session_events', 'provider_reports']) {
    db.prepare(`DELETE FROM ${table} WHERE file_key = ?`).run(fileKey);
  }
  db.prepare('DELETE FROM requests_sent WHERE session_id = ? AND agent_id IS ?').run(sessionId, agentId);
  if (role === 'main') db.prepare('DELETE FROM session_meta WHERE session_id = ?').run(sessionId);
}
