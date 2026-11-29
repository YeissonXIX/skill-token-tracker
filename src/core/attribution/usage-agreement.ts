export type AgreementStatus = 'exact' | 'close' | 'diverged' | 'unavailable';

export interface UsageAgreement {
  status: AgreementStatus;
  /** Tokens counted by the tracker. */
  tracked: number | null;
  /** Tokens reported by Claude Code's /usage. */
  reported: number | null;
  /** tracked - reported (signed). */
  difference: number | null;
  /** Agreement in [0, 100]; null when unavailable. Never 100 unless difference is exactly 0. */
  agreementPct: number | null;
}

/**
 * agreement = clamp(1 - |tracked - reported| / reported, 0, 1) * 100.
 * exact: difference is exactly 0 tokens. close: 99% <= agreement < 100%. diverged: agreement < 99%.
 * unavailable: no report, or Claude Code reported 0 tokens (the ratio is undefined).
 * A non-zero difference is never rounded up to 100%: the value is floored to 2 decimals and capped at 99.99.
 */
export function computeUsageAgreement(tracked: number, reported: number | null): UsageAgreement {
  if (reported === null || !Number.isFinite(reported) || reported <= 0 || !Number.isFinite(tracked)) {
    return { status: 'unavailable', tracked: null, reported: null, difference: null, agreementPct: null };
  }
  const difference = tracked - reported;
  if (difference === 0) return { status: 'exact', tracked, reported, difference, agreementPct: 100 };
  const raw = Math.min(100, Math.max(0, (1 - Math.abs(difference) / reported) * 100));
  const agreementPct = Math.min(99.99, Math.floor(raw * 100) / 100);
  return { status: raw >= 99 ? 'close' : 'diverged', tracked, reported, difference, agreementPct };
}
