import { describe, expect, it } from 'vitest';
import type { TokenUsage } from '@/core/domain/types';
import { reconcile } from '@/core/attribution/reconciliation';
import { buildSession } from '@/core/session/build-session';
import { emptyUsage } from '@/core/usage/token-usage';
import { Recorder, usage } from '../helpers/builders';

const M = 'model-a';
const counters = (u: TokenUsage) => ({ [M]: u });

describe('reconciliation', () => {
  it('verified: last snapshot is the reported total and the difference is auxiliary', () => {
    const result = reconcile({
      transcriptByModel: counters(usage(10, 20, 30, 40)),
      snapshots: [counters(usage(15, 20, 30, 40))],
      forkParent: null,
    });
    expect(result.status).toBe('verified');
    expect(result.reportedByModel).toEqual(counters(usage(15, 20, 30, 40)));
    expect(result.auxiliaryByModel).toEqual(counters(usage(5, 0, 0, 0)));
  });

  it('verified across a resume: cumulative snapshots in one file', () => {
    const result = reconcile({
      transcriptByModel: counters(usage(10, 20, 300, 40)),
      snapshots: [counters(usage(5, 10, 100, 20)), counters(usage(12, 25, 300, 40))],
      forkParent: null,
    });
    expect(result.status).toBe('verified');
    expect(result.reportedByModel).toEqual(counters(usage(12, 25, 300, 40)));
    expect(result.auxiliaryByModel[M]).toEqual(usage(2, 5, 0, 0));
  });

  it('fork_adjusted: subtracts the parent snapshot at the branch point', () => {
    const result = reconcile({
      transcriptByModel: counters(usage(2, 3, 40205, 352)),
      snapshots: [counters(usage(1179, 45, 102119, 18786))],
      forkParent: { sessionId: 'parent', reportAtBranch: counters(usage(1177, 42, 61914, 18434)) },
    });
    expect(result.status).toBe('fork_adjusted');
    expect(result.reportedByModel).toEqual(counters(usage(2, 3, 40205, 352)));
    expect(result.auxiliaryByModel[M]).toEqual(usage(0, 0, 0, 0));
  });

  it('reconstructed: sums the last snapshot of every monotonic run after a counter reset', () => {
    const result = reconcile({
      transcriptByModel: counters(usage(300, 30, 3000, 0)),
      snapshots: [
        counters(usage(100, 10, 1000, 0)),
        counters(usage(300, 30, 3000, 0)),
        counters(usage(50, 5, 500, 0)),
        counters(usage(80, 8, 800, 0)),
      ],
      forkParent: null,
    });
    expect(result.status).toBe('reconstructed');
    expect(result.reportedByModel).toEqual(counters(usage(380, 38, 3800, 0)));
    expect(result.auxiliaryByModel[M]).toEqual(usage(80, 8, 800, 0));
    expect(result.note).toContain('estimated');
  });

  it('unverified: reported below the transcript, or fork parent not found', () => {
    const lower = reconcile({
      transcriptByModel: counters(usage(200, 20, 30, 40)),
      snapshots: [counters(usage(100, 20, 30, 40))],
      forkParent: null,
    });
    expect(lower.status).toBe('unverified');
    expect(lower.reportedByModel).toBeNull();
    expect(lower.auxiliaryByModel).toEqual({});
    expect(lower.transcriptByModel[M]?.inputTokens).toBe(200);

    const orphan = reconcile({
      transcriptByModel: counters(usage(2, 3, 4, 5)),
      snapshots: [counters(usage(2, 3, 4, 5))],
      forkParent: { sessionId: 'parent', reportAtBranch: null },
    });
    expect(orphan.status).toBe('unverified');

    const missingModel = reconcile({
      transcriptByModel: { [M]: usage(1, 1, 1, 1), other: usage(1, 1, 1, 1) },
      snapshots: [counters(usage(5, 5, 5, 5))],
      forkParent: null,
    });
    expect(missingModel.status).toBe('unverified');
  });

  it('floor: without a report only the transcript is known', () => {
    const result = reconcile({ transcriptByModel: counters(usage(1, 2, 3, 4)), snapshots: [], forkParent: null });
    expect(result.status).toBe('floor');
    expect(result.reportedByModel).toBeNull();
    expect(result.auxiliaryByModel).toEqual({});
  });

  it('is computed by buildSession from owned requests of main and subagents', () => {
    const r = new Recorder().prompt('go')
      .request('m1', usage(2, 10, 100, 5), { tools: ['t1'] })
      .request('s1', usage(3, 4, 5), { agentId: 'ag1', model: 'model-b', fileKey: 'proj/sess-1/subagents/agent-ag1.jsonl' })
      .toolResult('t1', { spawnedAgentId: 'ag1' })
      .report({ [M]: usage(2, 10, 100, 5), 'model-b': usage(1003, 54, 5, 0) });
    const { reconciliation } = buildSession(r.input());
    expect(reconciliation.status).toBe('verified');
    expect(reconciliation.transcriptByModel).toEqual({ [M]: usage(2, 10, 100, 5), 'model-b': usage(3, 4, 5, 0) });
    expect(reconciliation.auxiliaryByModel['model-b']).toEqual(usage(1000, 50, 0, 0));
    expect(reconciliation.auxiliaryByModel[M]).toEqual(emptyUsage());
  });
});

describe('cache write reconciliation across TTL representations', () => {
  it('keeps auxiliary cache writes equal to the aggregate gap when TTL categories differ', () => {
    const result = reconcile({
      transcriptByModel: counters(usage(0, 0, 0, 100, 0)),
      snapshots: [counters(usage(0, 0, 0, 0, 120))], forkParent: null,
    });
    expect(result.status).toBe('verified');
    const aux = result.auxiliaryByModel[M]!;
    expect(aux.cacheWrite5mTokens + aux.cacheWrite1hTokens).toBe(20);
  });

  it('subtracts the fork baseline by aggregate cache writes without inflating owned usage', () => {
    const result = reconcile({
      transcriptByModel: counters(usage(0, 0, 0, 0, 20)),
      snapshots: [counters(usage(0, 0, 0, 0, 120))],
      forkParent: { sessionId: 'parent', reportAtBranch: counters(usage(0, 0, 0, 100, 0)) },
    });
    expect(result.status).toBe('fork_adjusted');
    const report = result.reportedByModel![M]!;
    expect(report.cacheWrite5mTokens + report.cacheWrite1hTokens).toBe(20);
    expect(result.auxiliaryByModel[M]).toEqual(emptyUsage());
  });
});
