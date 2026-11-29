import type { UsageVerdict, UsageVerificationRow, VerificationCategory } from '@/core/attribution/usage-verification';
import { DataTable, type DataTableColumn } from '@/components/DataTable';
import { Notice } from '@/components/Notice';
import { StatusBadge, type Tone } from '@/components/StatusBadge';
import { verifyUsageDefinitions } from '@/components/metric-definitions';
import { formatDateTime, formatTokens } from '@/lib/format';

export interface VerifyUsageResponse {
  verdict: UsageVerdict;
  transcriptWithinClaude: boolean;
  rows: UsageVerificationRow[];
  checkedAt: string;
  modelRequests: number;
  apiDurationMs: number;
}

const verdictLabels: Record<UsageVerdict, string> = { match: 'Match', mismatch: 'Mismatch', no_report: 'No report yet' };
const verdictTones: Record<UsageVerdict, Tone> = { match: 'success', mismatch: 'danger', no_report: 'warning' };
const verdictHelp: Record<UsageVerdict, string> = {
  match: verifyUsageDefinitions.match,
  mismatch: verifyUsageDefinitions.mismatch,
  no_report: verifyUsageDefinitions.noReport,
};
const categoryLabels: Record<VerificationCategory, string> = {
  input: 'Input',
  output: 'Output',
  cacheRead: 'Cache read',
  cacheWrite: 'Cache write',
};

function signed(value: number): string {
  return value > 0 ? `+${formatTokens(value)}` : formatTokens(value);
}

function percent(value: number | null): string {
  if (value === null) return 'n/a';
  const text = `${value.toFixed(1)}%`;
  return value > 0 ? `+${text}` : text;
}

const columns: DataTableColumn<UsageVerificationRow>[] = [
  { key: 'model', header: 'Model', render: (r) => r.model },
  { key: 'category', header: 'Category', render: (r) => categoryLabels[r.category] },
  { key: 'claude', header: 'Claude Code', align: 'right', help: verifyUsageDefinitions.claude, render: (r) => formatTokens(r.claude) },
  { key: 'report', header: 'Tracker (provider report)', align: 'right', help: verifyUsageDefinitions.trackerReport, render: (r) => formatTokens(r.trackerReport) },
  { key: 'dReport', header: 'Δ', align: 'right', render: (r) => signed(r.deltaReport) },
  { key: 'pReport', header: 'Δ%', align: 'right', render: (r) => percent(r.deltaReportPct) },
  { key: 'transcript', header: 'Tracker (transcript)', align: 'right', help: verifyUsageDefinitions.trackerTranscript, render: (r) => formatTokens(r.trackerTranscript) },
  { key: 'dTranscript', header: 'Δ', align: 'right', render: (r) => signed(r.deltaTranscript) },
  { key: 'pTranscript', header: 'Δ%', align: 'right', render: (r) => percent(r.deltaTranscriptPct) },
];

export function VerifyUsageResult({ result }: { result: VerifyUsageResponse }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge label={verdictLabels[result.verdict]} tone={verdictTones[result.verdict]} help={verdictHelp[result.verdict]} />
        <p className="text-xs text-content-secondary">
          Claude Code /usage ran locally: {result.modelRequests} model requests, {result.apiDurationMs} ms API time. Checked{' '}
          {formatDateTime(result.checkedAt)}.
        </p>
      </div>
      {result.verdict === 'no_report' ? (
        <Notice tone="info">
          <p className="text-xs text-content-secondary">{verifyUsageDefinitions.noReport}</p>
        </Notice>
      ) : (
        <>
          {result.verdict === 'match' || result.transcriptWithinClaude ? null : (
            <Notice tone="warning" title="Transcript exceeds Claude Code in some category">
              <p className="text-xs text-content-secondary">{verifyUsageDefinitions.transcriptExceeds}</p>
            </Notice>
          )}
          <DataTable columns={columns} rows={result.rows} getRowKey={(r) => `${r.model}:${r.category}`} />
          <p className="text-xs text-content-muted">{verifyUsageDefinitions.transcriptGap}</p>
        </>
      )}
    </div>
  );
}
