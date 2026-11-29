'use client';

import type { ReactNode } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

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

/** Expandable rows (step -> requests -> tool calls) on the shadcn/ui Accordion. */
export function Disclosure({ items, multiple = true, defaultOpenIds, className }: DisclosureProps) {
  const rootClassName = `w-full rounded-lg border border-border bg-surface ${className ?? ''}`;
  const rows = items.map((item) => (
    <AccordionItem key={item.id} value={item.id} className="border-border">
      <AccordionTrigger className="items-center px-3 py-2 hover:no-underline">
        {item.header}
      </AccordionTrigger>
      <AccordionContent className="px-3 pb-3 pt-1">{item.content}</AccordionContent>
    </AccordionItem>
  ));
  if (multiple) {
    return (
      <Accordion
        type="multiple"
        defaultValue={defaultOpenIds ? [...defaultOpenIds] : undefined}
        className={rootClassName}
      >
        {rows}
      </Accordion>
    );
  }
  return (
    <Accordion type="single" collapsible defaultValue={defaultOpenIds?.[0]} className={rootClassName}>
      {rows}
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
