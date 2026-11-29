'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { VerifyUsageResponse } from '@/components/sessions/VerifyUsageResult';

interface VerifyUsageState {
  result: VerifyUsageResponse | null;
  setResult: (result: VerifyUsageResponse | null) => void;
}

const VerifyUsageContext = createContext<VerifyUsageState | null>(null);

/** Shares the last Verify Usage result between the button and the "Claude Code reported tokens" card. Not persisted. */
export function VerifyUsageProvider({ children }: { children: ReactNode }) {
  const [result, setResult] = useState<VerifyUsageResponse | null>(null);
  const value = useMemo(() => ({ result, setResult }), [result]);
  return <VerifyUsageContext.Provider value={value}>{children}</VerifyUsageContext.Provider>;
}

export function useVerifyUsage(): VerifyUsageState {
  const ctx = useContext(VerifyUsageContext);
  if (!ctx) throw new Error('useVerifyUsage must be used inside VerifyUsageProvider');
  return ctx;
}
