import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { StatusBadge, type Tone } from '@/components/StatusBadge';
import { formatDuration } from '@/lib/format';
import type { ToolCallView } from '@/services/types';

const statusTones: Record<ToolCallView['status'], Tone> = {
  success: 'success',
  error: 'danger',
  interrupted: 'warning',
  pending: 'neutral',
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ToolCallRow({ call }: { call: ToolCallView }) {
  return (
    <Box className="flex-row flex-wrap items-center gap-x-3 gap-y-1 py-0.5">
      <Text className="text-xs font-medium text-foreground">{call.name}</Text>
      {call.label ? <Text className="max-w-[420px] text-xs text-content-secondary" numberOfLines={1}>{call.label}</Text> : null}
      <Text className="text-[11px] text-content-muted">{call.durationMs === null ? '-' : formatDuration(call.durationMs)}</Text>
      <StatusBadge label={call.status} tone={statusTones[call.status]} />
      {call.resultBytes !== null ? <Text className="text-[11px] text-content-muted">result {formatBytes(call.resultBytes)}</Text> : null}
    </Box>
  );
}

export function ToolCallList({ calls }: { calls: ToolCallView[] }) {
  if (calls.length === 0) return <Text className="text-xs text-content-muted">No tool calls.</Text>;
  return (
    <Box className="gap-0.5">
      {calls.map((call) => (
        <ToolCallRow key={call.toolUseId} call={call} />
      ))}
    </Box>
  );
}
