import { describe, expect, it } from 'vitest';
import { compareUsage } from '@/core/attribution/usage-verification';
import type { TokenUsage } from '@/core/domain/types';

function usage(i: number, o: number, r: number, w5: number, w1: number): TokenUsage {
  return { inputTokens: i, outputTokens: o, cacheReadTokens: r, cacheWrite5mTokens: w5, cacheWrite1hTokens: w1, thinkingTokens: 0 };
}
const claudeA = { inputTokens: 100, outputTokens: 50, cacheReadTokens: 1000, cacheWriteTokens: 200 };

describe('compareUsage', () => {
  it('matches when the report equals Claude Code and transcript is lower', () => {
    const r = compareUsage({ claude: { a: claudeA }, trackerReport: { a: usage(100, 50, 1000, 50, 150) }, trackerTranscript: { a: usage(90, 50, 900, 0, 200) } });
    expect(r.verdict).toBe('match');
    expect(r.transcriptWithinClaude).toBe(true);
    const input = r.rows.find((x) => x.category === 'input');
    expect(input).toMatchObject({ deltaTranscript: -10, deltaTranscriptPct: -10, deltaReport: 0, deltaReportPct: 0 });
  });

  it('reports mismatch on any difference or model set difference', () => {
    expect(compareUsage({ claude: { a: claudeA }, trackerReport: { a: usage(101, 50, 1000, 0, 200) }, trackerTranscript: {} }).verdict).toBe('mismatch');
    expect(compareUsage({ claude: { a: claudeA }, trackerReport: { a: usage(100, 50, 1000, 0, 200), b: usage(0, 0, 0, 0, 0) }, trackerTranscript: {} }).verdict).toBe('mismatch');
    expect(compareUsage({ claude: { a: claudeA }, trackerReport: null, trackerTranscript: {} }).verdict).toBe('mismatch');
  });

  it('returns no_report when Claude Code has no models or only zeros', () => {
    expect(compareUsage({ claude: {}, trackerReport: { a: usage(1, 1, 1, 1, 1) }, trackerTranscript: {} }).verdict).toBe('no_report');
    const zero = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(compareUsage({ claude: { a: zero }, trackerReport: null, trackerTranscript: {} }).verdict).toBe('no_report');
  });

  it('uses null percentage when Claude Code is 0 and delta is not, and flags transcript above Claude Code', () => {
    const r = compareUsage({ claude: { a: { ...claudeA, inputTokens: 0 } }, trackerReport: { a: usage(5, 50, 1000, 0, 200) }, trackerTranscript: { a: usage(5, 50, 1000, 0, 200) } });
    expect(r.rows.find((x) => x.category === 'input')).toMatchObject({ deltaReportPct: null, deltaTranscriptPct: null });
    expect(r.transcriptWithinClaude).toBe(false);
  });
});
