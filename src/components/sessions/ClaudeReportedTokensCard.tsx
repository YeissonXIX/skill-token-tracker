'use client';

import { Card } from '@/components/ui/card';
import { InfoTooltip } from '@/components/InfoTooltip';
import { StatusBadge, type Tone } from '@/components/StatusBadge';
import { agreementDefinitions } from '@/components/metric-definitions';
import { useVerifyUsage } from '@/components/sessions/VerifyUsageProvider';
import { computeUsageAgreement, type AgreementStatus } from '@/core/attribution/usage-agreement';
import { formatTokens } from '@/lib/format';

const tones: Record<AgreementStatus, Tone> = { exact: 'success', close: 'warning', diverged: 'danger', unavailable: 'neutral' };
const labels: Record<AgreementStatus, string> = { exact: 'Exact', close: 'Close', diverged: 'Diverged', unavailable: 'Not verified' };

export function ClaudeReportedTokensCard({ trackedTokens }: { trackedTokens: number }) {
  const { result, error } = useVerifyUsage();
  const reportedTotal = result && result.verdict !== 'no_report' ? result.rows.reduce((sum, r) => sum + r.claude, 0) : null;
  const a = computeUsageAgreement(trackedTokens, reportedTotal);
  const unavailable = a.status === 'unavailable';
  const sign = a.difference !== null && a.difference > 0 ? '+' : '';

  return (
    <Card className="gap-1 px-3 py-3 shadow-none">
      <div className="flex items-center gap-1">
        <span className="text-xs text-content-secondary">Claude Code reported tokens</span>
        <InfoTooltip text={agreementDefinitions.card} label="About: Claude Code reported tokens" />
      </div>
      <p className="text-xl font-semibold text-foreground">{a.reported === null ? 'Not verified' : formatTokens(a.reported)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge
          tone={tones[a.status]}
          label={unavailable ? labels.unavailable : `${labels[a.status]} · ${a.agreementPct?.toFixed(a.status === 'exact' ? 0 : 2)}%`}
          help={agreementDefinitions.agreement}
        />
        {a.difference !== null ? (
          <span className="text-xs text-content-muted">
            Difference {sign}
            {formatTokens(a.difference)}
          </span>
        ) : (
          <span className="text-xs text-content-muted">
            {error ?? (result?.verdict === 'no_report' ? 'Claude Code has no usage report yet' : 'Run Verify Usage above')}
          </span>
        )}
      </div>
    </Card>
  );
}
