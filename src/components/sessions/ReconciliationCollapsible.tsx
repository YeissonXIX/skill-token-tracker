'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

export interface ReconciliationCollapsibleProps {
  /** DOM id of the section; also the URL hash that opens it. */
  id: string;
  header: ReactNode;
  children: ReactNode;
}

export function ReconciliationCollapsible({ id, header, children }: ReconciliationCollapsibleProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function syncWithHash() {
      if (window.location.hash !== `#${id}`) return;
      setOpen(true);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
    }
    syncWithHash();
    window.addEventListener('hashchange', syncWithHash);
    return () => window.removeEventListener('hashchange', syncWithHash);
  }, [id]);

  return (
    <Card id={id} className="scroll-mt-4 gap-3 p-3 shadow-none">
      <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col gap-3">
        <CollapsibleTrigger className="group -m-1 flex w-[calc(100%+0.5rem)] items-center gap-3 rounded-md p-1 text-left transition-colors hover:bg-elevated focus-visible:outline-2 focus-visible:outline-ring">
          {header}
          <ChevronDown
            aria-hidden
            className="ml-auto size-4 shrink-0 text-content-muted transition-transform duration-200 group-data-[state=open]:rotate-180"
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-3">{children}</CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
