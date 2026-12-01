import { notFound } from 'next/navigation';
import { LiveRefresh } from '@/components/LiveRefresh';
import { MetricCard } from '@/components/MetricCard';
import { MetricGrid } from '@/components/MetricGrid';
import { TaskStatusBadge } from '@/components/TaskStatusBadge';
import { metricDefinitions } from '@/components/metric-definitions';
import { Breadcrumbs } from '@/components/shell/Breadcrumbs';
import { PageHeader } from '@/components/shell/PageHeader';
import { Timeline } from '@/components/task/Timeline';
import { formatDateTime, formatDuration, formatTokens } from '@/lib/format';
import { decodeParam, sessionHref, taskHref } from '@/lib/urls';
import { getSessionDetail } from '@/services/sessions';
import { getTaskDetail } from '@/services/tasks';

export const dynamic = 'force-dynamic';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      {children}
    </div>
  );
}

export default async function TaskDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionKey: string; taskId: string }>;
  searchParams: Promise<{ timeline?: string }>;
}) {
  const { sessionKey: rawKey, taskId } = await params;
  const showAllEvents = (await searchParams).timeline === 'all';
  const sessionKey = decodeParam(rawKey);
  const task = getTaskDetail(sessionKey, decodeParam(taskId));
  if (!task) notFound();
  const session = getSessionDetail(sessionKey);

  return (
    <>
      <LiveRefresh active={session?.isActive ?? false} />
      <Breadcrumbs
        items={[
          { label: 'Sessions', href: '/sessions' },
          { label: task.sessionTitle, href: sessionHref(sessionKey) },
          { label: `Task ${task.ordinal + 1}` },
        ]}
      />
      <PageHeader
        title={task.title}
        subtitle={`Started ${formatDateTime(task.startedAt)} · ${task.models.join(', ')}`}
        actions={<TaskStatusBadge status={task.status} />}
      />
      <MetricGrid>
        <MetricCard label="Total tokens" value={formatTokens(task.totalTokens)} help={metricDefinitions.totalTokens} />
        <MetricCard
          label="Duration"
          value={formatDuration(task.durationMs)}
          subValue={task.durationSource}
          help={task.durationSource === 'reported' ? metricDefinitions.durationReported : metricDefinitions.durationDerived}
        />
        <MetricCard label="Tool calls" value={formatTokens(task.toolCallCount)} help={metricDefinitions.toolCalls} />
        <MetricCard label="Model requests" value={formatTokens(task.modelRequestCount)} help={metricDefinitions.modelRequests} />
      </MetricGrid>
      <p className="text-xs text-content-muted">
        Session-level auxiliary requests are not included in task totals.
      </p>

      <Section title="Execution timeline">
        <Timeline events={task.timeline} showAll={showAllEvents} showAllHref={`${taskHref(sessionKey, task.ordinal)}?timeline=all`} />
      </Section>
    </>
  );
}
