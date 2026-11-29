import Link from 'next/link';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { Disclosure, type DisclosureItem } from '@/components/Disclosure';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDuration, formatTokens } from '@/lib/format';
import type { TimelineEvent } from '@/services/types';
import { AgentRunSummary } from './AgentRuns';
import { RequestSummary, formatClock } from './RequestsDisclosure';
import { ToolCallList, ToolCallRow } from './ToolCallList';

function Row({ at, kind, children }: { at: string; kind: string; children: React.ReactNode }) {
  return (
    <Box className="flex-1 flex-row flex-wrap items-center gap-x-3 gap-y-1">
      <Text className="w-16 text-xs tabular-nums text-content-muted">{formatClock(at)}</Text>
      <Text className="w-24 text-[11px] uppercase text-content-muted">{kind}</Text>
      {children}
    </Box>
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
            <Text className="text-xs font-medium text-foreground">{event.call.name}</Text>
            {event.call.label ? <Text className="max-w-[420px] text-xs text-content-secondary" numberOfLines={1}>{event.call.label}</Text> : null}
          </Row>
        ),
        content: <ToolCallRow call={event.call} />,
      };
    case 'tool_result':
      return {
        id,
        header: (
          <Row at={event.at} kind="Tool result">
            <Text className="text-xs text-foreground">{event.call.name}</Text>
            <Text className="text-[11px] text-content-muted">{event.call.status}</Text>
            {event.call.durationMs !== null ? <Text className="text-[11px] text-content-muted">{formatDuration(event.call.durationMs)}</Text> : null}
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
          <Text className="text-xs text-content-secondary">
            {event.run.modelRequestCount} request(s), {formatTokens(event.run.totalTokens)} tokens. Its requests are listed under the step that spawned it.
          </Text>
        ),
      };
    case 'compaction':
      return {
        id,
        header: (
          <Row at={event.at} kind="Compaction">
            <Text className="text-xs text-foreground">
              {event.trigger ?? 'compaction'}
              {event.preTokens !== null && event.postTokens !== null
                ? `: context ${formatTokens(event.preTokens)} to ${formatTokens(event.postTokens)} tokens`
                : ''}
            </Text>
          </Row>
        ),
        content: <Text className="text-xs text-content-secondary">The conversation was summarized to free context. Later requests start from a smaller context.</Text>,
      };
    case 'interruption':
      return {
        id,
        header: (
          <Row at={event.at} kind="Interruption">
            <StatusBadge label="Interrupted by user" tone="warning" />
          </Row>
        ),
        content: <Text className="text-xs text-content-secondary">The user interrupted the task.</Text>,
      };
    case 'api_error':
      return {
        id,
        header: (
          <Row at={event.at} kind="API error">
            <StatusBadge label="Error" tone="danger" />
          </Row>
        ),
        content: <Text className="text-xs text-content-secondary">{event.message ?? 'No message available.'}</Text>,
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
  if (events.length === 0) return <Text className="text-xs text-content-muted">No events.</Text>;
  const visible = showAll ? events : events.slice(0, TIMELINE_LIMIT);
  return (
    <Box className="gap-2">
      <Disclosure items={visible.map(toItem)} className="text-xs" />
      {visible.length < events.length ? (
        <Link href={showAllHref} className="text-xs text-primary underline">
          Showing {visible.length} of {events.length} events. Show all
        </Link>
      ) : null}
    </Box>
  );
}

