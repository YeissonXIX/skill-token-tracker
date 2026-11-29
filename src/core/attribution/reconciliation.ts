/**
 * Session reconciliation (docs/metrics.md section 6).
 *
 * Compares the transcript (owned requests) with the provider's cumulative `cost-state` counters.
 * The cost-state as authoritative counter follows claude-code-token-usage
 * (https://github.com/pierrebelin/claude-code-token-usage, MIT, (c) 2026 Pierre Belin).
 */
import type { ReconciliationModel, ReconciliationStatus, SessionBuildInput, TokenUsage } from '@/core/domain/types';
import { addUsage, cacheWriteTokens, clampUsage, emptyUsage, subtractUsage } from '@/core/usage/token-usage';

type Counters = Record<string, TokenUsage>;

export interface ReconciliationInput {
  /** Owned requests (main thread + subagents), per model. */
  transcriptByModel: Counters;
  /** Provider reports in file order. */
  snapshots: Counters[];
  forkParent: SessionBuildInput['forkParent'];
}

/** Categories that must be consistent. Thinking is a subset of output and cache writes are compared as a total. */
function checked(u: TokenUsage): number[] {
  return [u.inputTokens, u.outputTokens, u.cacheReadTokens, cacheWriteTokens(u)];
}

function get(counters: Counters, model: string): TokenUsage {
  return counters[model] ?? emptyUsage();
}

function modelsOf(...all: Counters[]): string[] {
  return [...new Set(all.flatMap((c) => Object.keys(c)))];
}

function isMonotonic(previous: Counters, next: Counters): boolean {
  return modelsOf(previous).every((model) => {
    const before = checked(get(previous, model));
    const after = checked(get(next, model));
    return before.every((value, i) => (after[i] ?? 0) >= value);
  });
}

function coversTranscript(reported: Counters, transcript: Counters): boolean {
  return Object.keys(transcript).every((model) => {
    const have = checked(get(reported, model));
    const need = checked(get(transcript, model));
    return need.every((value, i) => (have[i] ?? 0) >= value);
  });
}

/** TTL splits may be absent in older reports. Clamp the combined cache gap, never each
 * TTL independently: doing so would turn a representation change into extra tokens. */
function clampDifference(diff: TokenUsage): TokenUsage {
  const totalCacheWrite = Math.max(0, cacheWriteTokens(diff));
  const cacheWrite1hTokens = Math.min(totalCacheWrite, Math.max(0, diff.cacheWrite1hTokens));
  return { ...clampUsage(diff), cacheWrite1hTokens, cacheWrite5mTokens: totalCacheWrite - cacheWrite1hTokens };
}

function auxiliary(reported: Counters, transcript: Counters): Counters {
  const out: Counters = {};
  for (const model of modelsOf(reported, transcript)) {
    out[model] = clampDifference(subtractUsage(get(reported, model), get(transcript, model)));
  }
  return out;
}

function lastOf<T>(items: T[]): T | undefined {
  return items[items.length - 1];
}

export function reconcile(input: ReconciliationInput): ReconciliationModel {
  const { transcriptByModel, snapshots, forkParent } = input;
  const result = (
    status: ReconciliationStatus,
    reported: Counters | null,
    note: string | null,
  ): ReconciliationModel => ({
    status,
    transcriptByModel,
    reportedByModel: reported,
    auxiliaryByModel: reported ? auxiliary(reported, transcriptByModel) : {},
    note,
  });

  const last = lastOf(snapshots);
  if (!last) return result('floor', null, 'No provider report: transcript totals are a lower bound.');

  const monotonic = snapshots.every((s, i) => i === 0 || isMonotonic(snapshots[i - 1] ?? {}, s));

  if (forkParent) {
    if (!forkParent.reportAtBranch) {
      return result('unverified', null, 'Fork parent report at the branch point not found.');
    }
    if (!monotonic) return result('unverified', null, 'Fork provider counters are not monotonic.');
    const branch = forkParent.reportAtBranch;
    const adjusted: Counters = {};
    for (const model of modelsOf(last, branch)) {
      const diff = subtractUsage(get(last, model), get(branch, model));
      if (checked(diff).some((v) => v < 0)) {
        return result('unverified', null, 'Fork counters are lower than the parent report at the branch point.');
      }
      adjusted[model] = clampDifference(diff);
    }
    if (!coversTranscript(adjusted, transcriptByModel)) {
      return result('unverified', null, 'Reported usage is lower than the transcript.');
    }
    return result('fork_adjusted', adjusted, `Parent session ${forkParent.sessionId} usage at the branch point subtracted.`);
  }

  let reported: Counters = last;
  let status: ReconciliationStatus = 'verified';
  let note: string | null = null;
  if (!monotonic) {
    // Counter reset: sum the last snapshot of every monotonic run.
    const lastOfRuns: Counters[] = [];
    snapshots.forEach((s, i) => {
      const next = snapshots[i + 1];
      if (!next || !isMonotonic(s, next)) lastOfRuns.push(s);
    });
    reported = {};
    for (const model of modelsOf(...lastOfRuns)) {
      reported[model] = lastOfRuns.reduce((sum, run) => addUsage(sum, get(run, model)), emptyUsage());
    }
    status = 'reconstructed';
    note = 'Provider counter was reset; totals are the sum of its monotonic runs (estimated).';
  }
  if (!coversTranscript(reported, transcriptByModel)) {
    return result('unverified', null, 'Reported usage is lower than the transcript.');
  }
  return result(status, reported, note);
}
