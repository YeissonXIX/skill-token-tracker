import type { TokenUsage } from '@/core/domain/types';
import { totalProcessedTokens } from '@/core/usage/token-usage';
import { DataTable, type DataTableColumn } from '@/components/DataTable';
import { formatShare, formatTokens } from '@/lib/format';
import { usageToCategories } from '@/lib/usage';

export interface BreakdownRow {
  key: string;
  label: string;
  usage: TokenUsage;
  isTotal?: boolean;
}

/** Rows plus a final "Total" row computed from the given task total, so the table visibly sums to it. */
export function BreakdownTable({ firstColumn, rows, totalTokens }: { firstColumn: string; rows: BreakdownRow[]; totalTokens: number }) {
  const cell = (pick: (r: BreakdownRow) => number) => (r: BreakdownRow) => <span className={r.isTotal ? 'font-semibold' : ''}>{formatTokens(pick(r))}</span>;
  const columns: DataTableColumn<BreakdownRow>[] = [
    { key: 'label', header: firstColumn, render: (r) => <span className={r.isTotal ? 'font-semibold' : ''}>{r.label}</span> },
    { key: 'input', header: 'Input', align: 'right', render: cell((r) => usageToCategories(r.usage).input) },
    { key: 'output', header: 'Output', align: 'right', render: cell((r) => usageToCategories(r.usage).output) },
    { key: 'cacheRead', header: 'Cache read', align: 'right', render: cell((r) => usageToCategories(r.usage).cacheRead) },
    { key: 'cacheWrite', header: 'Cache write', align: 'right', render: cell((r) => usageToCategories(r.usage).cacheWrite) },
    { key: 'total', header: 'Total', align: 'right', render: cell((r) => totalProcessedTokens(r.usage)) },
    { key: 'share', header: 'Share', align: 'right', render: (r) => formatShare(totalProcessedTokens(r.usage), totalTokens) },
  ];
  return <DataTable columns={columns} rows={rows} getRowKey={(r) => r.key} />;
}
