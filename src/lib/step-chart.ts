import type { Precision, StepOccurrenceKind, TokenUsage, CausalBucket, CausalBucketKind } from '@/core/domain/types';
import { sumUsage } from '@/core/usage/token-usage';
import type { StepBarSingleRow, StepBarStackedRow } from '@/components/StepBarChart';
import { aggregateKey, weakestPrecision } from '@/services/step-utils';
import { usageToCategories } from './usage';

/** Light projection of a step occurrence for the client-side chart. */
export interface ChartStep {
  id: string;
  ordinal: number;
  label: string;
  kind: StepOccurrenceKind;
  stepIds: string[];
  skillName: string | null;
  precision: Precision;
  usage: TokenUsage;
  causalTokens: number;
}

export type StepGrouping = 'occurrences' | 'grouped';

export const causalBucketLabels: Record<CausalBucketKind, string> = {
  inherited_context: 'Context at task start',
  prompt_and_instructions: 'Prompt & skill instructions',
  context_rebase: 'Context rebase (compaction / rewind)',
};

interface Group {
  key: string;
  label: string;
  steps: ChartStep[];
}

function groups(steps: readonly ChartStep[], grouping: StepGrouping): Group[] {
  if (grouping === 'occurrences') {
    return steps.map((s) => ({ key: s.id, label: `${s.ordinal + 1}. ${s.label}`, steps: [s] }));
  }
  const map = new Map<string, Group>();
  for (const s of steps) {
    const key = aggregateKey(s);
    const existing = map.get(key);
    if (existing) existing.steps.push(s);
    else map.set(key, { key, label: s.label, steps: [s] });
  }
  return [...map.values()].map((g) => ({
    ...g,
    label: g.steps.length > 1 ? `${g.label} (x${g.steps.length})` : g.label,
  }));
}

/** "Requests during step" (exact): stacked by token category. Rows sum to the task total. */
export function buildStackedRows(steps: readonly ChartStep[], grouping: StepGrouping): StepBarStackedRow[] {
  return groups(steps, grouping).map((g) => ({
    key: g.key,
    label: g.label,
    precision: weakestPrecision(g.steps.map((s) => s.precision)),
    values: usageToCategories(sumUsage(g.steps.map((s) => s.usage))),
  }));
}

/** "Caused by step" (estimated): one value per step plus the causal buckets. Rows sum to the task total. */
export function buildCausalRows(
  steps: readonly ChartStep[],
  buckets: readonly CausalBucket[],
  grouping: StepGrouping,
): StepBarSingleRow[] {
  const rows: StepBarSingleRow[] = groups(steps, grouping).map((g) => ({
    key: g.key,
    label: g.label,
    precision: weakestPrecision(['estimated', ...g.steps.map((s) => s.precision)]),
    value: g.steps.reduce((sum, s) => sum + s.causalTokens, 0),
  }));
  for (const b of buckets) {
    rows.push({ key: `bucket:${b.kind}`, label: causalBucketLabels[b.kind], precision: 'estimated', value: b.tokens });
  }
  return rows;
}
