'use client';

import { useRouter } from 'next/navigation';
import { DataTable, type DataTableColumn } from '@/components/DataTable';
import { TaskStatusBadge } from '@/components/TaskStatusBadge';
import { formatDateTime, formatDuration, formatTokens } from '@/lib/format';
import { taskHref } from '@/lib/urls';
import type { TaskListItem } from '@/services/types';

export interface TasksTableProps {
  sessionKey: string;
  tasks: TaskListItem[];
}

export function TasksTable({ sessionKey, tasks }: TasksTableProps) {
  const router = useRouter();
  const columns: DataTableColumn<TaskListItem>[] = [
    { key: 'ordinal', header: '#', render: (t) => String(t.ordinal + 1) },
    { key: 'title', header: 'Task', render: (t) => <span className="block max-w-[360px] truncate font-medium">{t.title}</span> },
    { key: 'model', header: 'Model', render: (t) => t.models.join(', ') || '-' },
    { key: 'skill', header: 'Skill', render: (t) => t.skillNames.join(', ') || '-' },
    { key: 'date', header: 'Execution date', render: (t) => formatDateTime(t.startedAt) },
    { key: 'tokens', header: 'Total tokens', align: 'right', render: (t) => formatTokens(t.totalTokens) },
    {
      key: 'duration',
      header: 'Duration',
      align: 'right',
      help: 'Reported by Claude Code, or derived from timestamps (marked "derived") when no report exists.',
      render: (t) => (
        <span>
          {formatDuration(t.durationMs)}
          {t.durationSource === 'derived' ? <span className="ml-1 text-[10px] text-content-muted">derived</span> : null}
        </span>
      ),
    },
    { key: 'tools', header: 'Tool calls', align: 'right', render: (t) => String(t.toolCallCount) },
    { key: 'requests', header: 'Model requests', align: 'right', render: (t) => String(t.modelRequestCount) },
    { key: 'status', header: 'Status', render: (t) => <TaskStatusBadge status={t.status} /> },
  ];
  return (
    <DataTable
      columns={columns}
      rows={tasks}
      getRowKey={(t) => t.taskId}
      onRowClick={(t) => router.push(taskHref(sessionKey, t.ordinal))}
    />
  );
}
