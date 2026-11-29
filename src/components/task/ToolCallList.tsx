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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-0.5">
      <span className="text-xs font-medium text-foreground">{call.name}</span>
      {call.label ? <span className="max-w-[420px] truncate text-xs text-content-secondary">{call.label}</span> : null}
      <span className="text-[11px] text-content-muted">{call.durationMs === null ? '-' : formatDuration(call.durationMs)}</span>
      <StatusBadge label={call.status} tone={statusTones[call.status]} />
      {call.resultBytes !== null ? <span className="text-[11px] text-content-muted">result {formatBytes(call.resultBytes)}</span> : null}
    </div>
  );
}

export function ToolCallList({ calls }: { calls: ToolCallView[] }) {
  if (calls.length === 0) return <span className="text-xs text-content-muted">No tool calls.</span>;
  return (
    <div className="flex flex-col gap-0.5">
      {calls.map((call) => (
        <ToolCallRow key={call.toolUseId} call={call} />
      ))}
    </div>
  );
}
