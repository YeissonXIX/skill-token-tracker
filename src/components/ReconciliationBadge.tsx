'use client';

import type { ReconciliationStatus } from '@/core/domain/types';
import { reconciliationDefinitions, reconciliationLabels } from './metric-definitions';
import { StatusBadge, type Tone } from './StatusBadge';

const tones: Record<ReconciliationStatus, Tone> = {
  verified: 'success',
  fork_adjusted: 'info',
  reconstructed: 'warning',
  unverified: 'danger',
  floor: 'warning',
};

export interface ReconciliationBadgeProps {
  status: ReconciliationStatus;
}

export function ReconciliationBadge({ status }: ReconciliationBadgeProps) {
  return (
    <StatusBadge
      label={reconciliationLabels[status]}
      tone={tones[status]}
      help={reconciliationDefinitions[status]}
    />
  );
}
