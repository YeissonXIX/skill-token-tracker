import { describe, expect, it } from 'vitest';
import { computeUsageAgreement } from '@/core/attribution/usage-agreement';

describe('computeUsageAgreement', () => {
  it('is exact only when the difference is 0', () => {
    const r = computeUsageAgreement(1000, 1000);
    expect(r).toMatchObject({ status: 'exact', difference: 0, agreementPct: 100 });
  });
  it('is close at 99.5%', () => {
    const r = computeUsageAgreement(995, 1000);
    expect(r.status).toBe('close');
    expect(r.agreementPct).toBe(99.5);
    expect(r.difference).toBe(-5);
  });
  it('is close at exactly 99%', () => {
    expect(computeUsageAgreement(1010, 1000).status).toBe('close');
  });
  it('is diverged at 98%', () => {
    const r = computeUsageAgreement(980, 1000);
    expect(r.status).toBe('diverged');
    expect(r.agreementPct).toBe(98);
  });
  it('clamps agreement to 0', () => {
    expect(computeUsageAgreement(5000, 1000).agreementPct).toBe(0);
  });
  it('never shows 100% for a non-zero difference', () => {
    const r = computeUsageAgreement(1_000_000 - 1, 1_000_000);
    expect(r.status).toBe('close');
    expect(r.agreementPct).toBe(99.99);
  });
  it('is unavailable when missing or reported is 0', () => {
    expect(computeUsageAgreement(10, null).status).toBe('unavailable');
    expect(computeUsageAgreement(10, 0).status).toBe('unavailable');
    expect(computeUsageAgreement(10, null).agreementPct).toBeNull();
  });
});
