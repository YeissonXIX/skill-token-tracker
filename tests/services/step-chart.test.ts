import { describe, expect, it } from 'vitest';
import { buildCausalRows, buildStackedRows, type ChartStep } from '@/lib/step-chart';
import { usage } from '../helpers/builders';

const steps: ChartStep[] = [
  { id: 't:0', ordinal: 0, label: 'Count', kind: 'marked', stepIds: ['count'], skillName: 's', precision: 'exact', usage: usage(10, 5, 100, 20), causalTokens: 300 },
  { id: 't:1', ordinal: 1, label: 'Report', kind: 'marked', stepIds: ['report'], skillName: 's', precision: 'exact', usage: usage(1, 1, 10, 0, 5), causalTokens: 50 },
  { id: 't:2', ordinal: 2, label: 'Count', kind: 'marked', stepIds: ['count'], skillName: 's', precision: 'estimated', usage: usage(2, 2, 20, 0), causalTokens: 100 },
];

describe('step chart rows', () => {
  it('stacked occurrences keep the 4 categories (cache write = 5m + 1h) and sum to the total', () => {
    const rows = buildStackedRows(steps, 'occurrences');
    expect(rows).toHaveLength(3);
    expect(rows[1]?.values).toEqual({ input: 1, output: 1, cacheRead: 10, cacheWrite: 5 });
    const total = rows.reduce((s, r) => s + r.values.input + r.values.output + r.values.cacheRead + r.values.cacheWrite, 0);
    expect(total).toBe(10 + 5 + 100 + 20 + 1 + 1 + 10 + 5 + 2 + 2 + 20);
  });

  it('grouped merges repeated steps and uses the weakest precision', () => {
    const rows = buildStackedRows(steps, 'grouped');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ label: 'Count (x2)', precision: 'estimated' });
    expect(rows[0]?.values.cacheRead).toBe(120);
  });

  it('causal rows add buckets as estimated and sum to steps + buckets', () => {
    const rows = buildCausalRows(steps, [{ kind: 'inherited_context', tokens: 1000 }, { kind: 'prompt_and_instructions', tokens: 40 }], 'occurrences');
    expect(rows.map((r) => r.label).slice(-2)).toEqual(['Context at task start', 'Prompt & skill instructions']);
    expect(rows.every((r) => r.precision === 'estimated')).toBe(true);
    expect(rows.reduce((s, r) => s + r.value, 0)).toBe(300 + 50 + 100 + 1000 + 40);
  });
});
