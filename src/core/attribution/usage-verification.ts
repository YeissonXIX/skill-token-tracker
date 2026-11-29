import type { TokenUsage } from '@/core/domain/types';
import { cacheWriteTokens } from '@/core/usage/token-usage';

/** Tokens per model as printed by Claude Code's `/usage`. */
export interface ClaudeModelUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export type VerificationCategory = 'input' | 'output' | 'cacheRead' | 'cacheWrite';
export type UsageVerdict = 'match' | 'mismatch' | 'no_report';

export interface UsageVerificationRow {
  model: string;
  category: VerificationCategory;
  claude: number;
  trackerReport: number;
  trackerTranscript: number;
  deltaReport: number;
  /** null when Claude Code reports 0 and the delta is not 0. */
  deltaReportPct: number | null;
  deltaTranscript: number;
  deltaTranscriptPct: number | null;
}

export interface UsageVerification {
  verdict: UsageVerdict;
  /** True when the transcript never exceeds Claude Code's counters (gap = auxiliary requests). */
  transcriptWithinClaude: boolean;
  rows: UsageVerificationRow[];
}

export interface UsageVerificationInput {
  claude: Record<string, ClaudeModelUsage>;
  /** Raw last provider report as imported (not fork-adjusted). null when none exists. */
  trackerReport: Record<string, TokenUsage> | null;
  trackerTranscript: Record<string, TokenUsage>;
}

export const VERIFICATION_CATEGORIES: readonly VerificationCategory[] = ['input', 'output', 'cacheRead', 'cacheWrite'];

function fromTracker(usage: TokenUsage | undefined, category: VerificationCategory): number {
  if (!usage) return 0;
  switch (category) {
    case 'input':
      return usage.inputTokens;
    case 'output':
      return usage.outputTokens;
    case 'cacheRead':
      return usage.cacheReadTokens;
    case 'cacheWrite':
      return cacheWriteTokens(usage);
  }
}

function fromClaude(usage: ClaudeModelUsage | undefined, category: VerificationCategory): number {
  if (!usage) return 0;
  switch (category) {
    case 'input':
      return usage.inputTokens;
    case 'output':
      return usage.outputTokens;
    case 'cacheRead':
      return usage.cacheReadTokens;
    case 'cacheWrite':
      return usage.cacheWriteTokens;
  }
}

function pct(delta: number, base: number): number | null {
  if (base === 0) return delta === 0 ? 0 : null;
  return (delta / base) * 100;
}

export function compareUsage(input: UsageVerificationInput): UsageVerification {
  const report = input.trackerReport ?? {};
  const models = [...new Set([...Object.keys(input.claude), ...Object.keys(report), ...Object.keys(input.trackerTranscript)])].sort();

  const rows: UsageVerificationRow[] = [];
  for (const model of models) {
    for (const category of VERIFICATION_CATEGORIES) {
      const claude = fromClaude(input.claude[model], category);
      const trackerReport = fromTracker(report[model], category);
      const trackerTranscript = fromTracker(input.trackerTranscript[model], category);
      const deltaReport = trackerReport - claude;
      const deltaTranscript = trackerTranscript - claude;
      rows.push({
        model,
        category,
        claude,
        trackerReport,
        trackerTranscript,
        deltaReport,
        deltaReportPct: pct(deltaReport, claude),
        deltaTranscript,
        deltaTranscriptPct: pct(deltaTranscript, claude),
      });
    }
  }

  const claudeModels = Object.keys(input.claude);
  const claudeEmpty =
    claudeModels.length === 0 || claudeModels.every((model) => VERIFICATION_CATEGORIES.every((c) => fromClaude(input.claude[model], c) === 0));
  const reportModels = Object.keys(report).sort();
  const sameModels = claudeModels.length === reportModels.length && [...claudeModels].sort().every((m, i) => m === reportModels[i]);
  const verdict: UsageVerdict = claudeEmpty ? 'no_report' : sameModels && rows.every((r) => r.deltaReport === 0) ? 'match' : 'mismatch';

  return { verdict, transcriptWithinClaude: rows.every((r) => r.deltaTranscript <= 0), rows };
}
