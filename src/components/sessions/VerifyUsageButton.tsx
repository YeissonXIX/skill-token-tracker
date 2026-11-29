'use client';

import { useState } from 'react';
import { LoaderCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/InfoTooltip';
import { verifyUsageDefinitions } from '@/components/metric-definitions';
import { useVerifyUsage, type VerifyUsageResponse } from '@/components/sessions/VerifyUsageProvider';

export interface VerifyUsageButtonProps {
  sessionKey: string;
}

/** POST /api/sessions/:key/verify-usage: runs Claude Code's local /usage on a copy. Runs only on click. */
export function VerifyUsageButton({ sessionKey }: VerifyUsageButtonProps) {
  const [busy, setBusy] = useState(false);
  const { setResult, setError } = useVerifyUsage();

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
    <div className="flex items-center gap-1">
      <Button size="sm" onClick={verify} disabled={busy}>
        {busy ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : null}
        {busy ? 'Verifying' : 'Verify Usage'}
      </Button>
      <InfoTooltip text={verifyUsageDefinitions.overview} label="About: Verify Usage" />
    </div>
  );
}
