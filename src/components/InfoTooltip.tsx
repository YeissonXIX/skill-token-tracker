'use client';

import { InfoIcon } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export interface InfoTooltipProps {
  text: string;
  /** Accessible label of the trigger. */
  label?: string;
}

/**
 * Small "i" icon that shows `text` in a tooltip on hover/focus. The trigger is a `span` with
 * role="button" (not a `button`) because it is also rendered inside accordion triggers.
 */
export function InfoTooltip({ text, label = 'More information' }: InfoTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="button"
          tabIndex={0}
          aria-label={label}
          onClick={(event) => event.stopPropagation()}
          className="inline-flex cursor-help rounded-full text-content-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <InfoIcon className="size-3.5" aria-hidden />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">{text}</TooltipContent>
    </Tooltip>
  );
}
