'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, ButtonText } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

export interface SyncButtonProps {
  label?: string;
}

/** POST /api/sync (re-reads ~/.claude/projects), then refreshes the server-rendered page. */
export function SyncButton({ label = 'Sync now' }: SyncButtonProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const sync = async (): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch('/api/sync', { method: 'POST' });
      if (!response.ok) setFailed(true);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button size="sm" variant="outline" onPress={sync} isDisabled={busy} aria-label={label}>
      {busy ? <Spinner size="small" /> : null}
      <ButtonText>{failed ? 'Sync failed, retry' : busy ? 'Syncing' : label}</ButtonText>
    </Button>
  );
}
