'use client';

import { useState } from 'react';
import { useVerifyUsage } from '@/components/sessions/VerifyUsageProvider';
import { LoaderCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/Notice';
import { VerifyUsageResult, type VerifyUsageResponse } from '@/components/sessions/VerifyUsageResult';
import { verifyUsageDefinitions } from '@/components/metric-definitions';
import { InfoTooltip } from '@/components/InfoTooltip';

export interface VerifyUsageButtonProps {
  sessionKey: string;
}

/** POST /api/sessions/:key/verify-usage: runs Claude Code's local /usage on a copy and compares it. */
export function VerifyUsageButton({ sessionKey }: VerifyUsageButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { result, setResult } = useVerifyUsage();

  const verify = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/sessions/${encodeURIComponent(sessionKey)}/verify-usage`, { method: 'POST' });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string' ? body.error : 'Verification failed.';
        setError(message);
        return;
      }
      setResult(body as VerifyUsageResponse);
    } catch {
      setError('Verification failed. Is the server running?');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={verify} disabled={busy}>
          {busy ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : null}
          {busy ? 'Verifying' : 'Verify Usage'}
        </Button>
        <InfoTooltip text={verifyUsageDefinitions.overview} label="About: Verify Usage" />
      </div>
      {error ? (
        <Notice tone="warning" title="Verification failed">
          <p className="text-xs text-content-secondary">{error}</p>
        </Notice>
      ) : null}
      {result ? <VerifyUsageResult result={result} /> : null}
    </div>
  );
}
