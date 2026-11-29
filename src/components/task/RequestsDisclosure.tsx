import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { Disclosure } from '@/components/Disclosure';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDuration, formatTokens } from '@/lib/format';
import type { ModelRequestView } from '@/services/types';
import { CategoryValues } from './CategoryValues';
import { ToolCallList } from './ToolCallList';

export function formatClock(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '-' : d.toISOString().slice(11, 19);
}

export function RequestSummary({ request }: { request: ModelRequestView }) {
  return (
    <Box className="flex-1 gap-0.5">
      <Box className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <Text className="text-xs text-content-muted">{formatClock(request.startedAt)}</Text>
        <Text className="text-xs text-foreground">{request.model}</Text>
        <Text className="text-xs tabular-nums text-foreground">{formatTokens(request.totalTokens)}</Text>
        <Text className="text-[11px] text-content-muted">{request.durationMs === null ? 'duration n/a' : formatDuration(request.durationMs)}</Text>
        {request.stopReason ? <Text className="text-[11px] text-content-muted">{request.stopReason}</Text> : null}
        {request.toolCalls.length > 0 ? <Text className="text-[11px] text-content-muted">{request.toolCalls.length} tool call(s)</Text> : null}
        {request.stepMarkers.map((m) => (
          <StatusBadge key={m} label={`[step: ${m}]`} tone="primary" />
        ))}
        {request.isInherited ? <StatusBadge label="Inherited, not counted" tone="info" help="Copied from the fork parent session. Shown for context, never counted in totals." /> : null}
      </Box>
      <CategoryValues usage={request.usage} />
    </Box>
  );
}

export interface RequestsDisclosureProps {
  requests: ModelRequestView[];
  idPrefix: string;
}

/** Requests as expandable rows; each expands to its tool calls. */
export function RequestsDisclosure({ requests, idPrefix }: RequestsDisclosureProps) {
  if (requests.length === 0) return <Text className="text-xs text-content-muted">No requests.</Text>;
  return (
    <Disclosure
      items={requests.map((r) => ({
        id: `${idPrefix}:${r.messageId}`,
        header: <RequestSummary request={r} />,
        content: <ToolCallList calls={r.toolCalls} />,
      }))}
    />
  );
}
