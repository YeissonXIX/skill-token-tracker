/**
 * Causal (context-growth) attribution, docs/metrics.md section 5.
 *
 * Ported from claude-code-token-usage (https://github.com/pierrebelin/claude-code-token-usage,
 * MIT, (c) 2026 Pierre Belin): the context of each request is decomposed into the additions that
 * produced it, and every later request that re-reads an addition is charged to its cause.
 *
 * All arithmetic is on integers and there is no proportional rounding, so the identity holds exactly:
 *   sum(occurrence causal tokens) + sum(buckets) = sum over counted requests of the task of
 *   (context + output).
 * The delta added after a request that called tools is charged wholly to that request's occurrence:
 * splitting it among the tool calls would only move tokens between tool calls of the same occurrence.
 */
import type { CausalBucketKind, TokenUsage } from '@/core/domain/types';
import { contextTokens } from '@/core/usage/token-usage';

/** ctx(i) < 0.7 * ctx(i-1) marks a rewind / reset. Compared with integers: ctx(i) * 10 < ctx(i-1) * 7. */
const REWIND_NUMERATOR = 7;
const REWIND_DENOMINATOR = 10;

export interface CausalRequest {
  usage: TokenUsage;
  /** Owned by this session. Inherited fork requests only provide context. */
  counted: boolean;
  /** Index of the task the request belongs to, -1 when outside any task. */
  taskIndex: number;
  /** Index of the occurrence inside the task, -1 when outside any task. */
  occurrenceIndex: number;
  callsTools: boolean;
  /** A compaction happened between the previous main-thread request and this one. */
  afterCompaction: boolean;
}

export interface CausalTaskResult {
  occurrenceTokens: number[];
  buckets: Record<CausalBucketKind, number>;
}

type Component = 'rebase' | 'previous_output' | 'delta';

/**
 * `requests`: main-thread requests of the session in file order (owned and inherited).
 * `occurrenceCounts[t]`: number of step occurrences of task t.
 * Subagent tokens are not included: the caller adds them to the occurrence that spawned them.
 */
export function attributeCausal(requests: CausalRequest[], occurrenceCounts: number[]): CausalTaskResult[] {
  const results: CausalTaskResult[] = occurrenceCounts.map((count) => ({
    occurrenceTokens: new Array<number>(count).fill(0),
    buckets: { inherited_context: 0, prompt_and_instructions: 0, context_rebase: 0 },
  }));

  // Output tokens of a request are charged to its own occurrence.
  for (const r of requests) {
    const result = results[r.taskIndex];
    if (r.counted && result && r.occurrenceIndex >= 0) result.occurrenceTokens[r.occurrenceIndex] = (result.occurrenceTokens[r.occurrenceIndex] ?? 0) + r.usage.outputTokens;
  }

  // Context chain: requests that read context. A compaction flag on a skipped request moves to the next one.
  const chain: CausalRequest[] = [];
  let pendingCompaction = false;
  for (const r of requests) {
    pendingCompaction = pendingCompaction || r.afterCompaction;
    if (contextTokens(r.usage) === 0) continue;
    chain.push({ ...r, afterCompaction: pendingCompaction });
    pendingCompaction = false;
  }

  const ctx = chain.map((r) => contextTokens(r.usage));
  const isSegmentStart = chain.map((r, i) => {
    if (i === 0 || r.afterCompaction) return true;
    return (ctx[i] ?? 0) * REWIND_DENOMINATOR < (ctx[i - 1] ?? 0) * REWIND_NUMERATOR;
  });
  const isFirstOfTask = chain.map((r, i) => i === 0 || chain[i - 1]?.taskIndex !== r.taskIndex);

  const segmentStartOf: number[] = [];
  chain.forEach((_, i) => segmentStartOf.push(isSegmentStart[i] ? i : (segmentStartOf[i - 1] ?? 0)));

  const amountOf = (k: number, component: Component): number => {
    const current = ctx[k] ?? 0;
    if (component === 'rebase') return current;
    const previousOutput = chain[k - 1]?.usage.outputTokens ?? 0;
    if (component === 'previous_output') return previousOutput;
    return current - (ctx[k - 1] ?? 0) - previousOutput;
  };

  const charge = (j: number, k: number, component: Component): void => {
    const reader = chain[j];
    const writer = chain[k];
    if (!reader || !writer) return;
    const result = results[reader.taskIndex];
    if (!result) return;
    const amount = amountOf(k, component);
    // Additions made before the reader's task.
    if (writer.taskIndex !== reader.taskIndex) {
      result.buckets.inherited_context += amount;
      return;
    }
    const first = isFirstOfTask[k] ?? false;
    const previous = chain[k - 1];
    const addTo = (occurrenceIndex: number): void => {
      result.occurrenceTokens[occurrenceIndex] = (result.occurrenceTokens[occurrenceIndex] ?? 0) + amount;
    };
    if (component === 'rebase') {
      result.buckets[first ? 'inherited_context' : 'context_rebase'] += amount;
    } else if (component === 'previous_output') {
      if (first || !previous) result.buckets.inherited_context += amount;
      else addTo(previous.occurrenceIndex);
    } else if (first) {
      result.buckets.prompt_and_instructions += amount;
    } else if (previous?.callsTools) {
      addTo(previous.occurrenceIndex);
    } else {
      addTo(writer.occurrenceIndex);
    }
  };

  chain.forEach((reader, j) => {
    if (!reader.counted || reader.taskIndex < 0) return;
    for (let k = segmentStartOf[j] ?? j; k <= j; k++) {
      if (isSegmentStart[k]) charge(j, k, 'rebase');
      else {
        charge(j, k, 'previous_output');
        charge(j, k, 'delta');
      }
    }
  });

  return results;
}
