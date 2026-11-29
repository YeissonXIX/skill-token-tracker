import type { ReconciliationModel, TokenUsage } from '@/core/domain/types';
import { totalProcessedTokens } from '@/core/usage/token-usage';
import { DataTable, type DataTableColumn } from '@/components/DataTable';
import { Notice } from '@/components/Notice';
import { ReconciliationBadge } from '@/components/ReconciliationBadge';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { metricDefinitions, reconciliationDefinitions } from '@/components/metric-definitions';
import { formatTokens } from '@/lib/format';

export interface ReconciliationPanelProps {
  reconciliation: ReconciliationModel;
  forkedFromSessionId: string | null;
  inheritedMessageCount: number;
}

interface ModelRow {
  model: string;
  transcript: number;
  reported: number | null;
  auxiliary: number;
}

function total(usage: TokenUsage | undefined): number {
  return usage ? totalProcessedTokens(usage) : 0;
}

export function buildReconciliationRows(r: ReconciliationModel): ModelRow[] {
  const models = new Set([
    ...Object.keys(r.transcriptByModel),
    ...Object.keys(r.reportedByModel ?? {}),
    ...Object.keys(r.auxiliaryByModel),
  ]);
  return [...models].sort().map((model) => ({
    model,
    transcript: total(r.transcriptByModel[model]),
    reported: r.reportedByModel ? total(r.reportedByModel[model]) : null,
    auxiliary: total(r.auxiliaryByModel[model]),
  }));
}

export const RECONCILIATION_ID = 'reconciliation';

export function ReconciliationPanel({ reconciliation, forkedFromSessionId, inheritedMessageCount }: ReconciliationPanelProps) {
  const rows = buildReconciliationRows(reconciliation);
  const incomplete = reconciliation.status === 'floor' || reconciliation.status === 'unverified';
  const columns: DataTableColumn<ModelRow>[] = [
    { key: 'model', header: 'Model', render: (r) => r.model },
    { key: 'transcript', header: 'Transcript', align: 'right', help: 'Owned requests found in the transcript (main thread and subagents). Exact.', render: (r) => formatTokens(r.transcript) },
    { key: 'reported', header: 'Reported', align: 'right', help: 'Totals reported by Claude Code for this session, after fork adjustment or reconstruction.', render: (r) => (r.reported === null ? '-' : formatTokens(r.reported)) },
    { key: 'auxiliary', header: 'Auxiliary (unattributed)', align: 'right', help: metricDefinitions.auxiliary, render: (r) => formatTokens(r.auxiliary) },
  ];
  return (
    <Box nativeID={RECONCILIATION_ID} className="gap-3 rounded-lg border border-border bg-surface p-3">
      <Box className="flex-row flex-wrap items-center gap-3">
        <Text className="text-sm font-semibold text-foreground">Reconciliation</Text>
        <ReconciliationBadge status={reconciliation.status} />
        <Text className="flex-1 text-xs text-content-secondary">{reconciliationDefinitions[reconciliation.status]}</Text>
      </Box>
      {incomplete ? (
        <Notice tone="warning" title="Totals may be incomplete">
          <Text className="text-xs text-content-secondary">
            {reconciliation.status === 'floor'
              ? 'No provider report exists for this session, so transcript totals are a lower bound. Real consumption may be higher.'
              : 'The provider report could not be reconciled with the transcript. Only transcript totals are trusted, and real consumption may be higher.'}
          </Text>
        </Notice>
      ) : null}
      {forkedFromSessionId ? (
        <Notice tone="info">
          <Text className="text-xs text-content-secondary">
            Forked from {forkedFromSessionId}, {formatTokens(inheritedMessageCount)} inherited requests not counted.
          </Text>
        </Notice>
      ) : null}
      {reconciliation.note ? <Text className="text-xs text-content-muted">{reconciliation.note}</Text> : null}
      {rows.length > 0 ? <DataTable columns={columns} rows={rows} getRowKey={(r) => r.model} /> : null}
    </Box>
  );
}
