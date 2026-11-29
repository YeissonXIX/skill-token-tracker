import type { DatabaseSync } from 'node:sqlite';
import type { Row } from '@/persistence/mappers';
import { all, inList } from './util';

const REQUEST_COLUMNS = `m.message_id, m.agent_id, m.model, m.started_at, m.ended_at, m.stop_reason, m.skill_name,
  m.step_markers_json, m.input_tokens, m.output_tokens, m.cache_read_tokens, m.cache_write_5m_tokens,
  m.cache_write_1h_tokens, m.thinking_tokens, rs.at AS sent_at`;

const REQUEST_FROM = `FROM model_requests m
  LEFT JOIN requests_sent rs ON rs.session_id = m.session_id AND rs.request_ref = m.request_ref`;

/** Main-thread requests by message id (owned by the task's occurrences). */
export function queryRequestsByMessageIds(db: DatabaseSync, sessionId: string, messageIds: readonly string[]): Row[] {
  if (messageIds.length === 0) return [];
  const list = inList('m', messageIds);
  return all(
    db,
    `SELECT ${REQUEST_COLUMNS} ${REQUEST_FROM}
     WHERE m.session_id = :sid AND m.message_id IN (${list.sql}) ORDER BY m.started_at`,
    { sid: sessionId, ...list.params },
  );
}

/** Subagent requests by agent id. */
export function queryRequestsByAgentIds(db: DatabaseSync, sessionId: string, agentIds: readonly string[]): Row[] {
  if (agentIds.length === 0) return [];
  const list = inList('a', agentIds);
  return all(
    db,
    `SELECT ${REQUEST_COLUMNS} ${REQUEST_FROM}
     WHERE m.session_id = :sid AND m.agent_id IN (${list.sql}) ORDER BY m.started_at`,
    { sid: sessionId, ...list.params },
  );
}

/** Main-thread requests in a time range (used to find fork-inherited requests shown but not counted). */
export function queryMainRequestsInRange(db: DatabaseSync, sessionId: string, from: string, to: string): Row[] {
  return all(
    db,
    `SELECT ${REQUEST_COLUMNS} ${REQUEST_FROM}
     WHERE m.session_id = :sid AND m.agent_id IS NULL AND m.started_at >= :from AND m.started_at <= :to
     ORDER BY m.started_at`,
    { sid: sessionId, from, to },
  );
}

export function queryToolCallsByMessageIds(db: DatabaseSync, sessionId: string, messageIds: readonly string[]): Row[] {
  if (messageIds.length === 0) return [];
  const list = inList('m', messageIds);
  return all(
    db,
    `SELECT tool_use_id, message_id, name, label, at, result_at, status, result_bytes, spawned_agent_id
     FROM tool_calls WHERE session_id = :sid AND message_id IN (${list.sql}) AND name <> '' ORDER BY at`,
    { sid: sessionId, ...list.params },
  );
}

export function queryAgentRuns(db: DatabaseSync, sessionId: string, agentIds: readonly string[]): Row[] {
  if (agentIds.length === 0) return [];
  const list = inList('a', agentIds);
  return all(
    db,
    `SELECT agent_id, agent_type, description, model, depth FROM agent_runs
     WHERE session_id = :sid AND agent_id IN (${list.sql})`,
    { sid: sessionId, ...list.params },
  );
}

export function querySessionEventsInRange(db: DatabaseSync, sessionId: string, from: string, to: string): Row[] {
  return all(
    db,
    `SELECT kind, at, payload_json FROM session_events
     WHERE session_id = :sid AND kind IN ('compaction', 'api_error') AND at >= :from AND at <= :to ORDER BY at`,
    { sid: sessionId, from, to },
  );
}

export function queryInterruptsInRange(db: DatabaseSync, sessionId: string, from: string, to: string): Row[] {
  return all(
    db,
    `SELECT at FROM user_turns WHERE session_id = :sid AND turn_kind = 'interrupt' AND at >= :from AND at <= :to ORDER BY at`,
    { sid: sessionId, from, to },
  );
}

export function queryMessageIdsInSession(db: DatabaseSync, sessionId: string, messageIds: readonly string[]): Set<string> {
  if (messageIds.length === 0) return new Set();
  const list = inList('m', messageIds);
  const rows = all(
    db,
    `SELECT message_id FROM model_requests WHERE session_id = :sid AND message_id IN (${list.sql})`,
    { sid: sessionId, ...list.params },
  );
  return new Set(rows.map((r) => String(r.message_id)));
}
