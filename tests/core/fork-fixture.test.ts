import { describe, expect, it } from 'vitest';
import { buildSession } from '@/core/session/build-session';
import { loadFixture } from '../helpers/load-fixture';

const PARENT = 'cccccccc-0000-4000-8000-000000000003';
const FORK = 'dddddddd-0000-4000-8000-000000000004';
const H = 'claude-haiku-5-5';

describe('fork experiment (real numbers)', () => {
  it('parent: verified, auxiliary = report - transcript', async () => {
    const fx = await loadFixture('fork');
    expect(fx.errors).toEqual([]);
    const parent = buildSession(fx.inputs.get(PARENT) as NonNullable<ReturnType<typeof fx.inputs.get>>);
    expect(parent.forkedFromSessionId).toBeNull();
    expect(parent.modelRequestCount).toBe(2);
    expect(parent.usage).toMatchObject({ inputTokens: 4, outputTokens: 29, cacheReadTokens: 61914, cacheWrite5mTokens: 18434 });
    expect(parent.reconciliation.status).toBe('verified');
    expect(parent.reconciliation.reportedByModel?.[H]).toMatchObject({ inputTokens: 1177, outputTokens: 42, cacheReadTokens: 61914, cacheWrite5mTokens: 18434 });
    expect(parent.reconciliation.auxiliaryByModel[H]).toMatchObject({ inputTokens: 1173, outputTokens: 13, cacheReadTokens: 0, cacheWrite5mTokens: 0 });
  });

  it('fork: owns one request, fork_adjusted reported equals its own usage, auxiliary 0', async () => {
    const fx = await loadFixture('fork');
    const input = fx.inputs.get(FORK) as NonNullable<ReturnType<typeof fx.inputs.get>>;
    expect(input.forkParent?.sessionId).toBe(PARENT);
    expect(input.inheritedMessageIds).toEqual(['msg_f1', 'msg_f2']);
    const fork = buildSession(input);
    expect(fork.forkedFromSessionId).toBe(PARENT);
    expect(fork.inheritedMessageCount).toBe(2);
    expect(fork.modelRequestCount).toBe(1);
    expect(fork.usage).toMatchObject({ inputTokens: 2, outputTokens: 3, cacheReadTokens: 40205, cacheWrite5mTokens: 352 });
    expect(fork.reconciliation.status).toBe('fork_adjusted');
    expect(fork.reconciliation.reportedByModel?.[H]).toMatchObject({ inputTokens: 2, outputTokens: 3, cacheReadTokens: 40205, cacheWrite5mTokens: 352 });
    expect(fork.reconciliation.auxiliaryByModel[H]).toMatchObject({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0 });
  });
});
