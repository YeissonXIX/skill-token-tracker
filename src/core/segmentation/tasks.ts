/**
 * Task segmentation (docs/metrics.md section 3).
 *
 * A task is opened by a main-thread `prompt` or `slash_command` user turn. Every other
 * main-thread record belongs to the latest task opened before it (file order).
 */
import type {
  IsoTimestamp,
  ModelRequestRecord,
  SessionEventRecord,
  TaskStatus,
  ToolResultRecord,
  UserTurnRecord,
} from '@/core/domain/types';
import { comparePosition, maxTime, type Ordered } from '@/core/order';

const IN_PROGRESS_WINDOW_MS = 5 * 60 * 1000;

export interface TaskDraft {
  opener: UserTurnRecord;
  /** Main-thread requests (owned and inherited), in file order. */
  requests: ModelRequestRecord[];
  /** Main-thread user turns of the task, including the opener. */
  turns: UserTurnRecord[];
  events: SessionEventRecord[];
  toolResults: ToolResultRecord[];
}

export interface TaskSegmentationInput {
  /** Main-thread turns only (agentId === null). */
  turns: UserTurnRecord[];
  /** Main-thread requests only. */
  requests: ModelRequestRecord[];
  events: SessionEventRecord[];
  toolResults: ToolResultRecord[];
}

export function requestOrdered(r: ModelRequestRecord): Ordered {
  return { position: r.position, at: r.startedAt };
}

export function turnOrdered(t: UserTurnRecord): Ordered {
  return { position: t.position, at: t.at };
}

/** Index of the last start that is before `item`, or -1. `starts` must be sorted. */
export function taskIndexOf(item: Ordered, starts: Ordered[]): number {
  let lo = 0;
  let hi = starts.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const start = starts[mid];
    if (start && comparePosition(start, item) <= 0) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

function bucketize<T>(items: T[], toOrdered: (item: T) => Ordered, starts: Ordered[]): T[][] {
  const buckets: T[][] = starts.map(() => []);
  for (const item of items) {
    const index = taskIndexOf(toOrdered(item), starts);
    buckets[index]?.push(item);
  }
  return buckets;
}

export function draftTasks(input: TaskSegmentationInput): TaskDraft[] {
  const openers = input.turns
    .filter((t) => t.turnKind === 'prompt' || t.turnKind === 'slash_command')
    .sort((a, b) => comparePosition(turnOrdered(a), turnOrdered(b)));
  const starts = openers.map(turnOrdered);
  const requests = bucketize(
    [...input.requests].sort((a, b) => comparePosition(requestOrdered(a), requestOrdered(b))),
    requestOrdered,
    starts,
  );
  const turns = bucketize(
    [...input.turns].sort((a, b) => comparePosition(turnOrdered(a), turnOrdered(b))),
    turnOrdered,
    starts,
  );
  const events = bucketize(input.events, (e) => ({ position: e.position, at: e.at }), starts);
  const toolResults = bucketize(input.toolResults, (r) => ({ position: r.position, at: r.at }), starts);

  const drafts: TaskDraft[] = [];
  openers.forEach((opener, i) => {
    const taskRequests = requests[i] ?? [];
    // A slash command that triggered no model request (/clear, /model, ...) is not a task.
    if (opener.turnKind === 'slash_command' && taskRequests.length === 0) return;
    drafts.push({
      opener,
      requests: taskRequests,
      turns: turns[i] ?? [],
      events: events[i] ?? [],
      toolResults: toolResults[i] ?? [],
    });
  });
  return drafts;
}

export function taskTitle(draft: TaskDraft, ordinal: number): string {
  const preview = draft.opener.textPreview?.trim();
  return preview ? preview : `Task ${ordinal + 1}`;
}

/** Last record timestamp of the task. `extraTimes` carries subagent request times. */
export function taskEndedAt(draft: TaskDraft, extraTimes: IsoTimestamp[]): IsoTimestamp {
  let end = draft.opener.at;
  for (const t of draft.turns) end = maxTime(end, t.at);
  for (const r of draft.requests) end = maxTime(end, r.endedAt);
  for (const e of draft.events) end = maxTime(end, e.at);
  for (const r of draft.toolResults) end = maxTime(end, r.at);
  for (const t of extraTimes) end = maxTime(end, t);
  return end;
}

export function taskDuration(
  draft: TaskDraft,
  endedAt: IsoTimestamp,
): { durationMs: number; durationSource: 'reported' | 'derived' } {
  let reported = 0;
  let hasReported = false;
  for (const e of draft.events) {
    if (e.kind === 'turn_duration') {
      reported += e.durationMs;
      hasReported = true;
    }
  }
  if (hasReported) return { durationMs: reported, durationSource: 'reported' };
  const derived = Date.parse(endedAt) - Date.parse(draft.opener.at);
  return { durationMs: Number.isFinite(derived) ? Math.max(0, derived) : 0, durationSource: 'derived' };
}

export function taskStatus(
  draft: TaskDraft,
  endedAt: IsoTimestamp,
  isLastTask: boolean,
  now: IsoTimestamp,
): TaskStatus {
  if (draft.turns.some((t) => t.turnKind === 'interrupt')) return 'interrupted';
  const last = draft.requests[draft.requests.length - 1];
  const endedTurn = last?.stopReason === 'end_turn';
  if (!endedTurn && draft.events.some((e) => e.kind === 'api_error')) return 'error';
  if (endedTurn) return 'completed';
  if (isLastTask && Date.parse(now) - Date.parse(endedAt) < IN_PROGRESS_WINDOW_MS) {
    return 'in_progress';
  }
  return 'unknown';
}
