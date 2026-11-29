import type {
  AgentRunRecord,
  ModelRequestRecord,
  NormalizedRecord,
  ProviderReportRecord,
  RequestSentRecord,
  SessionEventRecord,
  SessionMetaRecord,
  ToolCallRecord,
  ToolResultRecord,
  UserTurnRecord,
} from '@/core/domain/types';
import { comparePosition } from '@/core/order';
import { mergeModelRequest } from '@/core/usage/merge-request';

export interface RecordSet {
  requests: ModelRequestRecord[];
  toolCalls: ToolCallRecord[];
  toolResults: ToolResultRecord[];
  turns: UserTurnRecord[];
  runs: AgentRunRecord[];
  sent: RequestSentRecord[];
  events: SessionEventRecord[];
  metas: SessionMetaRecord[];
  reports: ProviderReportRecord[];
}

function positionKey(r: { position: { fileKey: string; line: number } }): string {
  return `${r.position.fileKey}:${r.position.line}`;
}

function firstBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Map<string, T>();
  for (const item of items) if (!seen.has(key(item))) seen.set(key(item), item);
  return [...seen.values()];
}

/**
 * Groups records by kind and removes duplicates, so the builder is robust to receiving
 * several partial requests of one message or the same record twice.
 */
export function normalizeRecords(records: NormalizedRecord[]): RecordSet {
  const partials: ModelRequestRecord[] = [];
  const toolCalls: ToolCallRecord[] = [];
  const toolResults: ToolResultRecord[] = [];
  const turns: UserTurnRecord[] = [];
  const runs = new Map<string, AgentRunRecord>();
  const sent: RequestSentRecord[] = [];
  const events: SessionEventRecord[] = [];
  const metas: SessionMetaRecord[] = [];
  const reports: ProviderReportRecord[] = [];

  for (const record of records) {
    switch (record.kind) {
      case 'model_request': partials.push(record); break;
      case 'tool_call': toolCalls.push(record); break;
      case 'tool_result': toolResults.push(record); break;
      case 'user_turn': turns.push(record); break;
      case 'agent_run': {
        const previous = runs.get(record.agentId);
        runs.set(record.agentId, previous ? {
          ...previous,
          parentToolUseId: record.parentToolUseId ?? previous.parentToolUseId,
          agentType: record.agentType ?? previous.agentType,
          description: record.description ?? previous.description,
          model: record.model ?? previous.model,
          depth: record.depth,
        } : record);
        break;
      }
      case 'request_sent': sent.push(record); break;
      case 'session_meta': metas.push(record); break;
      case 'provider_report': reports.push(record); break;
      default: events.push(record);
    }
  }

  const byMessage = new Map<string, ModelRequestRecord>();
  const sortedPartials = [...partials].sort((a, b) =>
    comparePosition({ position: a.position, at: a.startedAt }, { position: b.position, at: b.startedAt }),
  );
  for (const partial of sortedPartials) {
    const existing = byMessage.get(partial.messageId);
    byMessage.set(partial.messageId, existing ? mergeModelRequest(existing, partial) : partial);
  }

  const byPosition = <T extends { position: { fileKey: string; line: number }; at: string }>(a: T, b: T) => comparePosition(a, b);
  return {
    requests: [...byMessage.values()],
    toolCalls: firstBy(toolCalls, (c) => c.toolUseId),
    toolResults: firstBy([...toolResults].reverse(), (r) => r.toolUseId).reverse(),
    turns: firstBy(turns, (t) => t.uuid).sort(byPosition),
    runs: [...runs.values()],
    sent: firstBy(sent, (s) => s.requestRef),
    events: firstBy(events, (e) => `${e.kind}:${positionKey(e)}`).sort(byPosition),
    metas: firstBy(metas, positionKey).sort((a, b) => comparePosition({ position: a.position, at: '' }, { position: b.position, at: '' })),
    reports: firstBy(reports, positionKey).sort((a, b) => comparePosition({ position: a.position, at: '' }, { position: b.position, at: '' })),
  };
}
