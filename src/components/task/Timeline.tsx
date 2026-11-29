import Link from 'next/link';
import { Disclosure, type DisclosureItem } from '@/components/Disclosure';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDuration, formatTokens } from '@/lib/format';
import type { TimelineEvent } from '@/services/types';
import { AgentRunSummary } from './AgentRuns';
import { RequestSummary, formatClock } from './RequestsDisclosure';
import { ToolCallList, ToolCallRow } from './ToolCallList';

function Row({ at, kind, children }: { at: string; kind: string; children: React.ReactNode }) {
  return (
    <div className="flex-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="w-16 shrink-0 text-xs tabular-nums text-content-muted">{formatClock(at)}</span>
      <span className="w-24 shrink-0 text-[11px] uppercase text-content-muted">{kind}</span>
      {children}
    </div>
  );
}

function toItem(event: TimelineEvent, index: number): DisclosureItem {
  const id = `${index}:${event.kind}`;
  switch (event.kind) {
    case 'model_request':
      return {
        id,
        header: (
          <Row at={event.at} kind="Request">
            <RequestSummary request={event.request} />
          </Row>
        ),
        content: <ToolCallList calls={event.request.toolCalls} />,
      };
    case 'tool_call':
      return {
        id,
        header: (
          <Row at={event.at} kind="Tool call">
            <span className="text-xs font-medium text-foreground">{event.call.name}</span>
            {event.call.label ? <span className="max-w-[420px] truncate text-xs text-content-secondary">{event.call.label}</span> : null}
          </Row>
        ),
        content: <ToolCallRow call={event.call} />,
      };
    case 'tool_result':
      return {
        id,
        header: (
          <Row at={event.at} kind="Tool result">
            <span className="text-xs text-foreground">{event.call.name}</span>
            <span className="text-[11px] text-content-muted">{event.call.status}</span>
            {event.call.durationMs !== null ? <span className="text-[11px] text-content-muted">{formatDuration(event.call.durationMs)}</span> : null}
          </Row>
        ),
        content: <ToolCallRow call={event.call} />,
      };
    case 'subagent':
      return {
        id,
        header: (
          <Row at={event.at} kind="Subagent">
            <AgentRunSummary run={event.run} />
          </Row>
        ),
        content: (
          <span className="text-xs text-content-secondary">
            {event.run.modelRequestCount} request(s), {formatTokens(event.run.totalTokens)} tokens. Its requests are listed under the step that spawned it.
          </span>
        ),
      };
    case 'compaction':
      return {
        id,
        header: (
          <Row at={event.at} kind="Compaction">
            <span className="text-xs text-foreground">
              {event.trigger ?? 'compaction'}
              {event.preTokens !== null && event.postTokens !== null
                ? `: context ${formatTokens(event.preTokens)} to ${formatTokens(event.postTokens)} tokens`
                : ''}
            </span>
          </Row>
        ),
        content: <span className="text-xs text-content-secondary">The conversation was summarized to free context. Later requests start from a smaller context.</span>,
      };
    case 'interruption':
      return {
        id,
        header: (
          <Row at={event.at} kind="Interruption">
            <StatusBadge label="Interrupted by user" tone="warning" />
          </Row>
        ),
        content: <span className="text-xs text-content-secondary">The user interrupted the task.</span>,
      };
    case 'api_error':
      return {
        id,
        header: (
          <Row at={event.at} kind="API error">
            <StatusBadge label="Error" tone="danger" />
          </Row>
        ),
        content: <span className="text-xs text-content-secondary">{event.message ?? 'No message available.'}</span>,
      };
  }
}

export const TIMELINE_LIMIT = 200;

export interface TimelineProps {
  events: TimelineEvent[];
  /** Show every event instead of the first TIMELINE_LIMIT. */
  showAll: boolean;
  /** Link that turns `showAll` on. */
  showAllHref: string;
}

export function Timeline({ events, showAll, showAllHref }: TimelineProps) {
  if (events.length === 0) return <span className="text-xs text-content-muted">No events.</span>;
  const visible = showAll ? events : events.slice(0, TIMELINE_LIMIT);
  return (
    <div className="flex flex-col gap-2">
      <Disclosure items={visible.map(toItem)} className="text-xs" />
      {visible.length < events.length ? (
        <Link href={showAllHref} className="text-xs text-primary underline">
          Showing {visible.length} of {events.length} events. Show all
        </Link>
      ) : null}
    </div>
  );
}

