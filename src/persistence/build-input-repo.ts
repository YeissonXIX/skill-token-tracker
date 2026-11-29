import type { DatabaseSync } from 'node:sqlite';
import type {
  ForkRelation,
  ForkResolutionInput,
  NormalizedRecord,
  ProviderId,
  SessionBuildInput,
  TokenUsage,
} from '@/core/domain/types';
import {
  num,
  rowToAgentRun,
  rowToModelRequest,
  rowToProviderReport,
  rowToRequestSent,
  rowToSessionEvent,
  rowToSessionMeta,
  rowToToolCall,
  rowToToolResult,
  rowIsCall,
  rowToUserTurn,
  str,
  numOrNull,
} from './mappers';

const MAIN_FILE_KEYS = "(SELECT file_key FROM source_files WHERE session_id = :session_id AND role = 'main')";

function mainFileKey(db: DatabaseSync, sessionId: string): string {
  const row = db.prepare("SELECT file_key FROM source_files WHERE session_id = ? AND role = 'main' ORDER BY file_key LIMIT 1").get(sessionId);
  return row ? str(row, 'file_key') : '';
}

/** All normalized records of one session (main + subagent transcripts), ordered by file and line. */
export function loadSessionRecords(db: DatabaseSync, sessionId: string): NormalizedRecord[] {
  const params = { session_id: sessionId };
  const records: NormalizedRecord[] = [];
  const all = (sql: string) => db.prepare(sql).all(params);

  for (const row of all('SELECT * FROM user_turns WHERE session_id = :session_id ORDER BY file_key, line')) records.push(rowToUserTurn(row));
  for (const row of all('SELECT * FROM model_requests WHERE session_id = :session_id ORDER BY file_key, line')) records.push(rowToModelRequest(row));
  const toolRows = all(`
    SELECT t.*, m.file_key AS req_file_key, m.line AS req_line
    FROM tool_calls t
    LEFT JOIN model_requests m ON m.session_id = t.session_id AND m.message_id = t.message_id
    WHERE t.session_id = :session_id
    ORDER BY t.at, t.tool_use_id`);
  for (const row of toolRows) {
    if (rowIsCall(row)) records.push(rowToToolCall(row));
    const result = rowToToolResult(row);
    if (result) records.push(result);
  }
  for (const row of all('SELECT * FROM agent_runs WHERE session_id = :session_id ORDER BY agent_id')) records.push(rowToAgentRun(row));
  for (const row of all('SELECT * FROM requests_sent WHERE session_id = :session_id ORDER BY at, request_ref')) records.push(rowToRequestSent(row));
  for (const row of all('SELECT * FROM session_events WHERE session_id = :session_id ORDER BY file_key, line')) records.push(rowToSessionEvent(row));
  for (const row of all('SELECT * FROM provider_reports WHERE session_id = :session_id ORDER BY file_key, line')) records.push(rowToProviderReport(row));
  const meta = db.prepare('SELECT * FROM session_meta WHERE session_id = :session_id').get(params);
  if (meta) records.push(rowToSessionMeta(meta, mainFileKey(db, sessionId)));
  return records;
}

/** Sessions (other than the given ones) that share at least one message id with any given session. */
export function findSessionsSharingMessages(db: DatabaseSync, sessionIds: Iterable<string>): string[] {
  const statement = db.prepare(`
    SELECT DISTINCT b.session_id AS session_id
    FROM model_requests a
    JOIN model_requests b ON b.message_id = a.message_id AND b.session_id <> a.session_id
    WHERE a.session_id = ?`);
  const found = new Set<string>();
  for (const sessionId of sessionIds) {
    for (const row of statement.all(sessionId)) found.add(str(row, 'session_id'));
  }
  return [...found].sort();
}

/** Fork-detection summary of one session (main transcript only). */
export function loadForkResolutionInput(db: DatabaseSync, sessionId: string): ForkResolutionInput {
  const params = { session_id: sessionId };
  const birth = db.prepare("SELECT MIN(birthtime_ms) AS b FROM source_files WHERE session_id = :session_id AND role = 'main'").get(params);
  const requests = db
    .prepare(`SELECT message_id, line FROM model_requests WHERE session_id = :session_id AND agent_id IS NULL AND file_key IN ${MAIN_FILE_KEYS} ORDER BY line`)
    .all(params)
    .map((row) => ({ messageId: str(row, 'message_id'), line: num(row, 'line') }));
  const reportLines = db
    .prepare(`SELECT line FROM provider_reports WHERE session_id = :session_id AND file_key IN ${MAIN_FILE_KEYS} ORDER BY line`)
    .all(params)
    .map((row) => num(row, 'line'));
  return { sessionId, fileBirthtimeMs: birth ? numOrNull(birth, 'b') : null, requests, reportLines };
}

/** Parent's provider report located at `line` of its main transcript, or null. */
export function loadProviderReportAt(db: DatabaseSync, sessionId: string, line: number | null): Record<string, TokenUsage> | null {
  if (line === null) return null;
  const row = db
    .prepare(`SELECT * FROM provider_reports WHERE session_id = :session_id AND line = :line AND file_key IN ${MAIN_FILE_KEYS} ORDER BY file_key LIMIT 1`)
    .get({ session_id: sessionId, line });
  return row ? rowToProviderReport(row).byModel : null;
}

/**
 * Picks the relation that defines a child's fork parent. In a chain several relations can name the
 * same child; the one that hands it the most inherited messages is its closest ancestor chain link,
 * and inherited ids of all relations are unioned.
 */
export function selectRelationForChild(relations: ForkRelation[], childSessionId: string): { relation: ForkRelation; inheritedMessageIds: string[] } | null {
  const own = relations.filter((r) => r.childSessionId === childSessionId);
  if (own.length === 0) return null;
  const best = own.reduce((a, b) => (b.inheritedMessageIds.length > a.inheritedMessageIds.length ? b : a));
  const inherited = new Set<string>();
  for (const relation of own) for (const id of relation.inheritedMessageIds) inherited.add(id);
  return { relation: best, inheritedMessageIds: [...inherited] };
}

export function loadSessionBuildInput(
  db: DatabaseSync,
  provider: ProviderId,
  sessionId: string,
  relations: ForkRelation[],
  now: string,
): SessionBuildInput {
  const selected = selectRelationForChild(relations, sessionId);
  return {
    provider,
    sessionId,
    records: loadSessionRecords(db, sessionId),
    inheritedMessageIds: selected?.inheritedMessageIds ?? [],
    forkParent: selected
      ? {
          sessionId: selected.relation.parentSessionId,
          reportAtBranch: loadProviderReportAt(db, selected.relation.parentSessionId, selected.relation.parentReportAtBranchLine),
        }
      : null,
    now,
  };
}

export function sessionProvider(db: DatabaseSync, sessionId: string): ProviderId | null {
  const row = db.prepare('SELECT provider FROM source_files WHERE session_id = ? LIMIT 1').get(sessionId);
  return row ? (str(row, 'provider') as ProviderId) : null;
}
