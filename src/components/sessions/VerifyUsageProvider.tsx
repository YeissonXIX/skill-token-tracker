'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { UsageVerdict, UsageVerificationRow } from '@/core/attribution/usage-verification';

export interface VerifyUsageResponse {
  verdict: UsageVerdict;
  transcriptWithinClaude: boolean;
  rows: UsageVerificationRow[];
  checkedAt: string;
  modelRequests: number;
  apiDurationMs: number;
}

interface VerifyUsageState {
  result: VerifyUsageResponse | null;
  setResult: (result: VerifyUsageResponse | null) => void;
  error: string | null;
  setError: (error: string | null) => void;
}

const VerifyUsageContext = createContext<VerifyUsageState | null>(null);

/** Shares the last Verify Usage result between the header button and the "Claude Code reported tokens" card. Not persisted. */
export function VerifyUsageProvider({ children }: { children: ReactNode }) {
  const [result, setResult] = useState<VerifyUsageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = useMemo(() => ({ result, setResult, error, setError }), [result, error]);
  return <VerifyUsageContext.Provider value={value}>{children}</VerifyUsageContext.Provider>;
}

export function useVerifyUsage(): VerifyUsageState {
  const ctx = useContext(VerifyUsageContext);
  if (!ctx) throw new Error('useVerifyUsage must be used inside VerifyUsageProvider');
  return ctx;
}
