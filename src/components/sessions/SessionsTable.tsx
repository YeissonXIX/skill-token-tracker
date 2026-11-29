'use client';

import { useRouter } from 'next/navigation';
import { DataTable, type DataTableColumn } from '@/components/DataTable';
import { ReconciliationBadge } from '@/components/ReconciliationBadge';
import { StatusBadge } from '@/components/StatusBadge';
import { Text } from '@/components/ui/text';
import { formatDateTime, formatDuration, formatRelative, formatTokens } from '@/lib/format';
import { sessionHref } from '@/lib/urls';
import type { SessionListItem } from '@/services/types';

export interface SessionsTableProps {
  sessions: SessionListItem[];
}

export function SessionsTable({ sessions }: SessionsTableProps) {
  const router = useRouter();
  const columns: DataTableColumn<SessionListItem>[] = [
    {
      key: 'title',
      header: 'Session',
      render: (s) => (
        <span className="inline-flex items-center gap-2">
          <span className="max-w-[280px] truncate font-medium">{s.title}</span>
          {s.isActive ? <StatusBadge label="Live" tone="success" /> : null}
        </span>
      ),
    },
    { key: 'project', header: 'Project', render: (s) => s.projectName ?? '-' },
    { key: 'provider', header: 'Provider', render: (s) => s.provider },
    { key: 'model', header: 'Model', render: (s) => s.primaryModel ?? '-' },
    { key: 'created', header: 'Created', render: (s) => formatDateTime(s.createdAt) },
    {
      key: 'last',
      header: 'Last activity',
      render: (s) => (
        <span title={formatDateTime(s.lastActivityAt)}>
          <Text className="text-[13px] text-foreground">{formatRelative(s.lastActivityAt)}</Text>
        </span>
      ),
    },
    { key: 'tasks', header: 'Tasks', align: 'right', render: (s) => String(s.taskCount) },
    { key: 'tokens', header: 'Total tokens', align: 'right', render: (s) => formatTokens(s.totalTokens) },
    { key: 'duration', header: 'Duration', align: 'right', render: (s) => formatDuration(s.durationMs) },
    { key: 'reconciliation', header: 'Reconciliation', render: (s) => <ReconciliationBadge status={s.reconciliationStatus} /> },
  ];
  return (
    <DataTable
      columns={columns}
      rows={sessions}
      getRowKey={(s) => s.sessionKey}
      onRowClick={(s) => router.push(sessionHref(s.sessionKey))}
    />
  );
}
