'use client';

import type { ReactNode } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionHeader,
  AccordionIcon,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { ChevronDownIcon } from '@/components/ui/icon';

export interface DisclosureItem {
  id: string;
  /** Always-visible row content (label, tokens, badges). */
  header: ReactNode;
  /** Hidden until expanded. May contain a nested Disclosure. */
  content: ReactNode;
}

export interface DisclosureProps {
  items: readonly DisclosureItem[];
  /** Allow several items open at once. Default true. */
  multiple?: boolean;
  defaultOpenIds?: readonly string[];
  /** Tailwind classes for nested levels, e.g. an indent. */
  className?: string;
}

/** Expandable rows (step -> requests -> tool calls) on Gluestack Accordion. */
export function Disclosure({ items, multiple = true, defaultOpenIds, className }: DisclosureProps) {
  return (
    <Accordion
      type={multiple ? 'multiple' : 'single'}
      isCollapsible
      defaultValue={defaultOpenIds ? [...defaultOpenIds] : undefined}
      className={`w-full rounded-lg border border-border bg-surface ${className ?? ''}`}
    >
      {items.map((item) => (
        <AccordionItem key={item.id} value={item.id} className="border-b border-border bg-transparent">
          <AccordionHeader className="m-0 py-0">
            <AccordionTrigger className="px-3 py-2">
              <>
                {item.header}
                <AccordionIcon as={ChevronDownIcon} />
              </>
            </AccordionTrigger>
          </AccordionHeader>
          <AccordionContent className="px-3 pb-3 pt-1">{item.content}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

export interface ExpandableRowProps {
  id: string;
  header: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}

/** A single expandable row. */
export function ExpandableRow({ id, header, children, defaultOpen = false }: ExpandableRowProps) {
  return (
    <Disclosure
      items={[{ id, header, content: children }]}
      defaultOpenIds={defaultOpen ? [id] : undefined}
    />
  );
}
