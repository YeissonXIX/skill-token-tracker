'use client';

import { Icon, InfoIcon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Tooltip, TooltipContent, TooltipText } from '@/components/ui/tooltip';

export interface InfoTooltipProps {
  text: string;
  /** Accessible label of the trigger. */
  label?: string;
}

/** Small "i" icon that shows `text` in a tooltip on hover/focus. */
export function InfoTooltip({ text, label = 'More information' }: InfoTooltipProps) {
  return (
    <Tooltip
      placement="top"
      openDelay={150}
      trigger={(triggerProps) => (
        <Pressable {...triggerProps} aria-label={label} className="rounded-full">
          <Icon as={InfoIcon} size="xs" className="text-content-muted" />
        </Pressable>
      )}
    >
      <TooltipContent className="max-w-xs bg-elevated border border-border-strong">
        <TooltipText className="text-xs leading-4 text-foreground">{text}</TooltipText>
      </TooltipContent>
    </Tooltip>
  );
}
