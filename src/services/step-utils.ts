import type { Precision, StepOccurrence } from '@/core/domain/types';

const PRECISION_RANK: Record<Precision, number> = { exact: 0, estimated: 1, unattributed: 2 };

export function weakestPrecision(values: readonly Precision[]): Precision {
  return values.reduce<Precision>((worst, p) => (PRECISION_RANK[p] > PRECISION_RANK[worst] ? p : worst), 'exact');
}

export function aggregateKey(o: Pick<StepOccurrence, 'kind' | 'skillName' | 'stepIds' | 'label'>): string {
  if (o.kind === 'marked') return `marked:${o.skillName ?? ''}:${o.stepIds.join('+')}`;
  if (o.kind === 'inferred') return `inferred:${o.label}`;
  return o.kind;
}
