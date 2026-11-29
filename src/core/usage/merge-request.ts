/**
 * Merge of partial model-request records that share one message id.
 *
 * The "maximum per usage category" rule for partial snapshots comes from agent-trail
 * (https://github.com/camtrik/agent-trail, MIT, (c) 2026 camtrik and contributors).
 */
import type { ModelRequestRecord } from '@/core/domain/types';
import { compareTime } from '@/core/order';
import { maxUsage } from './token-usage';

function orderedUnion(a: string[], b: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of [...a, ...b]) {
    if (!seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }
  return out;
}

function startsBefore(a: ModelRequestRecord, b: ModelRequestRecord): boolean {
  if (a.position.fileKey === b.position.fileKey && compareTime(a.startedAt, b.startedAt) === 0) {
    return a.position.line < b.position.line;
  }
  return compareTime(a.startedAt, b.startedAt) < 0;
}

/**
 * Idempotent: merging a record with itself, or merging the same partial twice, changes nothing.
 * `existing` wins ties for "first non-null" fields; the record that ends last supplies the stop reason.
 */
export function mergeModelRequest(
  existing: ModelRequestRecord,
  incoming: ModelRequestRecord,
): ModelRequestRecord {
  const incomingFirst = startsBefore(incoming, existing);
  const first = incomingFirst ? incoming : existing;
  const second = incomingFirst ? existing : incoming;
  const incomingEndsLast = compareTime(incoming.endedAt, existing.endedAt) >= 0;
  return {
    ...existing,
    requestId: existing.requestId ?? incoming.requestId,
    requestRef: existing.requestRef ?? incoming.requestRef,
    startedAt: first.startedAt,
    endedAt: incomingEndsLast ? incoming.endedAt : existing.endedAt,
    position: first.position,
    model: existing.model || incoming.model,
    usage: maxUsage(existing.usage, incoming.usage),
    usageSource:
      existing.usageSource === 'iterations' || incoming.usageSource === 'iterations'
        ? 'iterations'
        : 'top_level',
    stopReason: incomingEndsLast
      ? (incoming.stopReason ?? existing.stopReason)
      : (existing.stopReason ?? incoming.stopReason),
    skillName: existing.skillName ?? incoming.skillName,
    stepMarkers: orderedUnion(first.stepMarkers, second.stepMarkers),
    narrationPreview: first.narrationPreview ?? second.narrationPreview,
    toolUseIds: orderedUnion(first.toolUseIds, second.toolUseIds),
  };
}
