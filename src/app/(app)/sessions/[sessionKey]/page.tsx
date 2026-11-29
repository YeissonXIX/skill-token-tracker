import { notFound } from 'next/navigation';
import { LiveRefresh } from '@/components/LiveRefresh';
import { MetricCard } from '@/components/MetricCard';
import { MetricGrid } from '@/components/MetricGrid';
import { metricDefinitions } from '@/components/metric-definitions';
import { ReconciliationPanel } from '@/components/sessions/ReconciliationPanel';
import { ClaudeReportedTokensCard } from '@/components/sessions/ClaudeReportedTokensCard';
import { VerifyUsageProvider } from '@/components/sessions/VerifyUsageProvider';
import { TasksTable } from '@/components/sessions/TasksTable';
import { EmptyState } from '@/components/EmptyState';
import { Breadcrumbs } from '@/components/shell/Breadcrumbs';
import { PageHeader } from '@/components/shell/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDateTime, formatDuration, formatTokens } from '@/lib/format';
import { decodeParam } from '@/lib/urls';
import { getSessionDetail } from '@/services/sessions';

export const dynamic = 'force-dynamic';

export default async function SessionDetailsPage({ params }: { params: Promise<{ sessionKey: string }> }) {
  const sessionKey = decodeParam((await params).sessionKey);
  const session = getSessionDetail(sessionKey);
  if (!session) notFound();

  return (
    <>
      <LiveRefresh active={session.isActive} />
      <Breadcrumbs items={[{ label: 'Sessions', href: '/sessions' }, { label: session.title }]} />
      <PageHeader
        title={session.title}
        subtitle={[
          session.projectName,
          session.models.join(', '),
          session.gitBranch ? `branch ${session.gitBranch}` : null,
          `last activity ${formatDateTime(session.lastActivityAt)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={session.isActive ? <StatusBadge label="Live" tone="success" /> : null}
      />
      <VerifyUsageProvider>
        <MetricGrid>
          <MetricCard label="Total tokens" value={formatTokens(session.totalTokens)} help={metricDefinitions.totalTokens} />
          <ClaudeReportedTokensCard trackedTokens={session.totalTokens} />
          <MetricCard label="Total tasks" value={formatTokens(session.taskCount)} />
          <MetricCard label="Total duration" value={formatDuration(session.durationMs)} help={metricDefinitions.durationReported} />
          <MetricCard label="Tool calls" value={formatTokens(session.toolCallCount)} help={metricDefinitions.toolCalls} />
          <MetricCard label="Model requests" value={formatTokens(session.modelRequestCount)} help={metricDefinitions.modelRequests} />
        </MetricGrid>
        <ReconciliationPanel
          sessionKey={session.sessionKey}
          reconciliation={session.reconciliation}
          forkedFromSessionId={session.forkedFromSessionId}
          inheritedMessageCount={session.inheritedMessageCount}
        />
      </VerifyUsageProvider>
      {session.tasks.length === 0 ? (
        <EmptyState title="No tasks" description="This session has no tasks with model requests." />
      ) : (
        <TasksTable sessionKey={session.sessionKey} tasks={session.tasks} />
      )}
    </>
  );
}
