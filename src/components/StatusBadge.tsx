'use client';

import { Badge, BadgeText } from '@/components/ui/badge';
import { HStack } from '@/components/ui/hstack';
import { InfoTooltip } from './InfoTooltip';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'primary';

const toneClasses: Record<Tone, { box: string; text: string }> = {
  neutral: { box: 'bg-elevated border-border-strong', text: 'text-content-secondary' },
  primary: { box: 'bg-primary/15 border-primary/40', text: 'text-primary' },
  success: { box: 'bg-success/15 border-success/40', text: 'text-success' },
  warning: { box: 'bg-warning/15 border-warning/40', text: 'text-warning' },
  danger: { box: 'bg-danger/15 border-danger/40', text: 'text-danger' },
  info: { box: 'bg-info/15 border-info/40', text: 'text-info' },
};

export interface StatusBadgeProps {
  label: string;
  tone: Tone;
  /** Tooltip text; omit for no tooltip. */
  help?: string;
  /** Extra classes for the colored dot/box, e.g. precision colors. */
  className?: string;
  textClassName?: string;
}

/** Shared outlined badge used by Precision/Reconciliation/TaskStatus badges. */
export function StatusBadge({ label, tone, help, className, textClassName }: StatusBadgeProps) {
  const classes = toneClasses[tone];
  return (
    <HStack space="xs" className="items-center">
      <Badge
        variant="outline"
        className={`rounded-md border px-1.5 py-0 ${className ?? classes.box}`}
      >
        <BadgeText className={`text-[10px] normal-case ${textClassName ?? classes.text}`}>
          {label}
        </BadgeText>
      </Badge>
      {help ? <InfoTooltip text={help} label={`About: ${label}`} /> : null}
    </HStack>
  );
}
