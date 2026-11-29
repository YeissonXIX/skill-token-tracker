import type { TokenUsage } from '@/core/domain/types';
import type { TokenCategoryValues } from '@/components/TokenBreakdown';

/** Four display categories; cache write = 5m + 1h. Thinking is already inside output. */
export function usageToCategories(u: TokenUsage): TokenCategoryValues {
  return {
    input: u.inputTokens,
    output: u.outputTokens,
    cacheRead: u.cacheReadTokens,
    cacheWrite: u.cacheWrite5mTokens + u.cacheWrite1hTokens,
  };
}
