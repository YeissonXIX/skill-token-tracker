'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export interface LiveRefreshProps {
  /** Refresh only while something on the page is active. */
  active: boolean;
  intervalMs?: number;
}

/** Re-runs the server components every few seconds while a session is live. Renders nothing. */
export function LiveRefresh({ active, intervalMs = 5000 }: LiveRefreshProps) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs, router]);
  return null;
}
