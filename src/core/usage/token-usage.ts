import type { TokenUsage } from '@/core/domain/types';

export function emptyUsage(): TokenUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 0,
    thinkingTokens: 0,
  };
}

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWrite5mTokens: a.cacheWrite5mTokens + b.cacheWrite5mTokens,
    cacheWrite1hTokens: a.cacheWrite1hTokens + b.cacheWrite1hTokens,
    thinkingTokens: a.thinkingTokens + b.thinkingTokens,
  };
}

/** Category-wise maximum (used to merge partial snapshots of one response). */
export function maxUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: Math.max(a.inputTokens, b.inputTokens),
    outputTokens: Math.max(a.outputTokens, b.outputTokens),
    cacheReadTokens: Math.max(a.cacheReadTokens, b.cacheReadTokens),
    cacheWrite5mTokens: Math.max(a.cacheWrite5mTokens, b.cacheWrite5mTokens),
    cacheWrite1hTokens: Math.max(a.cacheWrite1hTokens, b.cacheWrite1hTokens),
    thinkingTokens: Math.max(a.thinkingTokens, b.thinkingTokens),
  };
}

/** Category-wise a - b. May be negative: callers decide whether to clamp. */
export function subtractUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens - b.inputTokens,
    outputTokens: a.outputTokens - b.outputTokens,
    cacheReadTokens: a.cacheReadTokens - b.cacheReadTokens,
    cacheWrite5mTokens: a.cacheWrite5mTokens - b.cacheWrite5mTokens,
    cacheWrite1hTokens: a.cacheWrite1hTokens - b.cacheWrite1hTokens,
    thinkingTokens: a.thinkingTokens - b.thinkingTokens,
  };
}

export function clampUsage(u: TokenUsage): TokenUsage {
  return {
    inputTokens: Math.max(0, u.inputTokens),
    outputTokens: Math.max(0, u.outputTokens),
    cacheReadTokens: Math.max(0, u.cacheReadTokens),
    cacheWrite5mTokens: Math.max(0, u.cacheWrite5mTokens),
    cacheWrite1hTokens: Math.max(0, u.cacheWrite1hTokens),
    thinkingTokens: Math.max(0, u.thinkingTokens),
  };
}

export function sumUsage(items: Iterable<TokenUsage>): TokenUsage {
  let total = emptyUsage();
  for (const item of items) total = addUsage(total, item);
  return total;
}

/** 5m + 1h cache writes. */
export function cacheWriteTokens(u: TokenUsage): number {
  return u.cacheWrite5mTokens + u.cacheWrite1hTokens;
}

/** Tokens the model read as context: input + cache read + cache write. */
export function contextTokens(u: TokenUsage): number {
  return u.inputTokens + u.cacheReadTokens + cacheWriteTokens(u);
}

/** input + output + cache read + cache write. Thinking is already inside output. */
export function totalProcessedTokens(u: TokenUsage): number {
  return contextTokens(u) + u.outputTokens;
}
