'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDuration } from '@/lib/format';
import { formatClock12, toTimelineRows, type TimelineRow } from '@/lib/timeline-rows';
import type { TimelineEvent } from '@/services/types';

export const TIMELINE_LIMIT = 200;

export interface TimelineProps {
  events: TimelineEvent[];
  /** Show every event instead of the first TIMELINE_LIMIT. */
  showAll: boolean;
  /** Link that turns `showAll` on. */
  showAllHref: string;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
      {copied ? 'Copied' : 'Copy command'}
    </Button>
  );
}

function Row({ row, open, onToggle }: { row: TimelineRow; open: boolean; onToggle: () => void }) {
  const tone = row.muted ? 'text-content-muted' : 'text-foreground';
  const cell = `px-3 py-2 text-base ${tone}`;
  return (
    <Fragment>
      <TableRow aria-expanded={open} onClick={onToggle} className="cursor-pointer border-border hover:bg-elevated">
        <TableCell className={`${cell} tabular-nums`}>
          <span className="flex items-center gap-1">
            <ChevronRight aria-hidden className={`size-4 shrink-0 text-content-muted transition-transform ${open ? 'rotate-90' : ''}`} />
            <span suppressHydrationWarning>{formatClock12(row.at)}</span>
          </span>
        </TableCell>
        <TableCell className={`${cell} truncate`}>{row.action}</TableCell>
        <TableCell className={`${cell} truncate`} title={row.title}>
          {row.title}
        </TableCell>
        <TableCell className={`${cell} text-right tabular-nums`}>
          {row.durationMs === null ? '-' : formatDuration(row.durationMs)}
        </TableCell>
      </TableRow>
      {open ? (
        <TableRow className="border-border hover:bg-transparent">
          <TableCell colSpan={4} className="bg-elevated px-3 py-2">
            {row.command ? (
              <div className="flex items-start gap-3">
                <pre className="min-w-0 flex-1 whitespace-pre-wrap break-all font-mono text-sm text-content-secondary">{row.command}</pre>
                <CopyButton text={row.command} />
              </div>
            ) : (
              <span className="text-base text-content-muted">No command recorded.</span>
            )}
          </TableCell>
        </TableRow>
      ) : null}
    </Fragment>
  );
}

export function Timeline({ events, showAll, showAllHref }: TimelineProps) {
  const [showRequests, setShowRequests] = useState(false);
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(new Set());

  if (events.length === 0) return <span className="text-sm text-content-muted">No events.</span>;
  const visible = showAll ? events : events.slice(0, TIMELINE_LIMIT);
  const rows = toTimelineRows(visible, { showRequests });

  const toggle = (key: string): void =>
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="flex flex-col gap-2">
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-content-secondary">
        <Checkbox checked={showRequests} onCheckedChange={(v) => setShowRequests(v === true)} />
        Show model requests
      </label>
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <Table className="table-fixed">
          <colgroup>
            <col className="w-36" />
            <col className="w-28" />
            <col />
            <col className="w-24" />
          </colgroup>
          <TableHeader>
            <TableRow className="bg-elevated hover:bg-elevated">
              <TableHead className="h-auto px-3 py-2">Time</TableHead>
              <TableHead className="h-auto px-3 py-2">Action</TableHead>
              <TableHead className="h-auto px-3 py-2">Description</TableHead>
              <TableHead className="h-auto px-3 py-2 text-right">Duration</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <Row key={row.key} row={row} open={openKeys.has(row.key)} onToggle={() => toggle(row.key)} />
            ))}
          </TableBody>
        </Table>
      </div>
      {visible.length < events.length ? (
        <Link href={showAllHref} className="text-sm text-primary underline">
          Showing {visible.length} of {events.length} events. Show all
        </Link>
      ) : null}
    </div>
  );
}
