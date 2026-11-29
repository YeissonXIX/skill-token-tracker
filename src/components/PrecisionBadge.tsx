'use client';

import type { Precision } from '@/core/domain/types';
import { precisionDefinitions, precisionLabels } from './metric-definitions';
import { StatusBadge } from './StatusBadge';

const classes: Record<Precision, { box: string; text: string }> = {
  exact: { box: 'bg-prec-exact/15 border-prec-exact/40', text: 'text-prec-exact' },
  estimated: { box: 'bg-prec-estimated/15 border-prec-estimated/40', text: 'text-prec-estimated' },
  unattributed: {
    box: 'bg-prec-unattributed/15 border-prec-unattributed/40',
    text: 'text-prec-unattributed',
  },
};

export interface PrecisionBadgeProps {
  precision: Precision;
  /** Hide the explanatory tooltip (e.g. dense tables). */
  noTooltip?: boolean;
}

export function PrecisionBadge({ precision, noTooltip = false }: PrecisionBadgeProps) {
  return (
    <StatusBadge
      label={precisionLabels[precision]}
      tone="neutral"
      className={classes[precision].box}
      textClassName={classes[precision].text}
      help={noTooltip ? undefined : precisionDefinitions[precision]}
    />
  );
}
