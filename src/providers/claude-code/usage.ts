import type { TokenUsage } from '@/core/domain/types';
import { addUsage, emptyUsage } from '@/core/usage/token-usage';
import { asArray, asNumber, asObject, tokenCount, type JsonObject } from './json';

/** Cache write split: explicit 5m/1h counts, else everything counts as 5m (docs/metrics.md section 1). */
function cacheWrites(total: unknown, fiveMinutes: unknown, oneHour: unknown): { w5m: number; w1h: number } {
  if (asNumber(fiveMinutes) !== null || asNumber(oneHour) !== null) {
    return { w5m: tokenCount(fiveMinutes), w1h: tokenCount(oneHour) };
  }
  return { w5m: tokenCount(total), w1h: 0 };
}

function fromBlock(block: JsonObject): TokenUsage {
  const creation = asObject(block.cache_creation);
  const { w5m, w1h } = cacheWrites(
    block.cache_creation_input_tokens,
    creation?.ephemeral_5m_input_tokens,
    creation?.ephemeral_1h_input_tokens,
  );
  return {
    inputTokens: tokenCount(block.input_tokens),
    outputTokens: tokenCount(block.output_tokens),
    cacheReadTokens: tokenCount(block.cache_read_input_tokens),
    cacheWrite5mTokens: w5m,
    cacheWrite1hTokens: w1h,
    thinkingTokens: tokenCount(asObject(block.output_tokens_details)?.thinking_tokens),
  };
}

/** `message.usage` -> TokenUsage. Non-empty `iterations` are summed; otherwise top-level fields. */
export function parseMessageUsage(raw: unknown): { usage: TokenUsage; source: 'top_level' | 'iterations' } {
  const usage = asObject(raw);
  if (!usage) return { usage: emptyUsage(), source: 'top_level' };
  const iterations = asArray(usage.iterations).flatMap((i) => {
    const o = asObject(i);
    return o ? [fromBlock(o)] : [];
  });
  const topLevel = fromBlock(usage);
  if (iterations.length === 0) return { usage: topLevel, source: 'top_level' };
  const summed = iterations.reduce(addUsage, emptyUsage());
  return {
    usage: { ...summed, thinkingTokens: summed.thinkingTokens || topLevel.thinkingTokens },
    source: 'iterations',
  };
}

/** One `cost-state.modelUsage[model]` entry. */
export function parseCostStateUsage(raw: JsonObject): TokenUsage {
  const { w5m, w1h } = cacheWrites(
    raw.cacheCreationInputTokens,
    raw.cacheCreationEphemeral5mInputTokens,
    raw.cacheCreationEphemeral1hInputTokens,
  );
  return {
    inputTokens: tokenCount(raw.inputTokens),
    outputTokens: tokenCount(raw.outputTokens),
    cacheReadTokens: tokenCount(raw.cacheReadInputTokens),
    cacheWrite5mTokens: w5m,
    cacheWrite1hTokens: w1h,
    thinkingTokens: tokenCount(raw.thinkingTokens),
  };
}
