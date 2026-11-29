/**
 * Public API of the core layer. Owned by the architect (Opus).
 * Other layers import only from '@/core' and '@/core/domain/types'.
 *
 * Expected signatures (implemented by the core implementer):
 *   buildSession(input: SessionBuildInput): SessionModel
 *   resolveForks(inputs: ForkResolutionInput[]): ForkRelation[]
 *   mergeModelRequest(existing: ModelRequestRecord, incoming: ModelRequestRecord): ModelRequestRecord
 *   emptyUsage(): TokenUsage
 *   addUsage(a: TokenUsage, b: TokenUsage): TokenUsage
 *   totalProcessedTokens(u: TokenUsage): number
 *   contextTokens(u: TokenUsage): number
 *   cacheWriteTokens(u: TokenUsage): number
 */
export { buildSession } from './session/build-session';
export { resolveForks } from './session/forks';
export { mergeModelRequest } from './usage/merge-request';
export {
  emptyUsage,
  addUsage,
  totalProcessedTokens,
  contextTokens,
  cacheWriteTokens,
} from './usage/token-usage';
