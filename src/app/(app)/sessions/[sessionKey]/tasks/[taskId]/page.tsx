import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { EmptyState } from '@/components/EmptyState';
import { LiveRefresh } from '@/components/LiveRefresh';
import { MetricCard } from '@/components/MetricCard';
import { MetricGrid } from '@/components/MetricGrid';
import { Notice } from '@/components/Notice';
import { StatusBadge } from '@/components/StatusBadge';
import { TaskStatusBadge } from '@/components/TaskStatusBadge';
import { TokenBreakdown } from '@/components/TokenBreakdown';
import { metricDefinitions } from '@/components/metric-definitions';
import { Breadcrumbs } from '@/components/shell/Breadcrumbs';
import { PageHeader } from '@/components/shell/PageHeader';
import { BreakdownTable } from '@/components/task/BreakdownTables';
import { StepList } from '@/components/task/StepList';
import { StepsSection } from '@/components/task/StepsSection';
import { Timeline } from '@/components/task/Timeline';
import { formatDateTime, formatDuration, formatShare, formatTokens } from '@/lib/format';
import type { ChartStep } from '@/lib/step-chart';
import { decodeParam, sessionHref, taskHref } from '@/lib/urls';
import { usageToCategories } from '@/lib/usage';
import { getSessionDetail } from '@/services/sessions';
import { getTaskDetail } from '@/services/tasks';
import type { TaskDetail } from '@/services/types';

export const dynamic = 'force-dynamic';

const INSTRUMENT_SNIPPET =
  'Step markers: when you begin a step, write its marker exactly as shown, alone on a line, in the same message as that step\'s tool calls. Write `[step: end]` alone on a line before the final summary.';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box className="gap-2">
      <Text className="text-sm font-semibold text-foreground">{title}</Text>
      {children}
    </Box>
  );
}

function StepNotices({ task }: { task: TaskDetail }) {
  return (
    <>
      {task.segmentation !== 'markers' ? (
        <Notice tone="info" title="Steps are inferred or unattributed">
          <Text className="text-xs text-content-secondary">
            This run has no step markers, so steps are inferred or unattributed. Instrument the skill to measure steps exactly.
          </Text>
          <Text className="text-xs text-content-muted">Add to the end of SKILL.md, and a `[step: id]` marker in front of each step:</Text>
          <Text className="rounded-md bg-elevated px-2 py-1 font-mono text-[11px] text-content-secondary">{INSTRUMENT_SNIPPET}</Text>
        </Notice>
      ) : null}
      {task.unmarkedDeclaredStepIds.length > 0 ? (
        <Box className="flex-row flex-wrap items-center gap-2">
          <Text className="text-xs text-content-secondary">Declared steps without a marker:</Text>
          {task.unmarkedDeclaredStepIds.map((u) => (
            <StatusBadge
              key={`${u.skillName}:${u.stepId}`}
              label={`No marker: ${u.stepId}`}
              tone="neutral"
              help="No marker was written for this step. It may still have run: its work, if any, is counted inside a neighbouring step."
            />
          ))}
        </Box>
      ) : null}
    </>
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

  const categories = usageToCategories(task.usage);
  const chartSteps: ChartStep[] = task.steps.map((s) => ({
    id: s.occurrence.id,
    ordinal: s.occurrence.ordinal,
    label: s.occurrence.label,
    kind: s.occurrence.kind,
    stepIds: s.occurrence.stepIds,
    skillName: s.occurrence.skillName,
    precision: s.occurrence.precision,
    usage: s.occurrence.requestUsage,
    causalTokens: s.occurrence.causalTokens,
  }));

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
        <MetricCard label="Input" value={formatTokens(categories.input)} subValue={formatShare(categories.input, task.totalTokens)} help={metricDefinitions.input} markerClassName="bg-tok-input" />
        <MetricCard label="Output" value={formatTokens(categories.output)} subValue={formatShare(categories.output, task.totalTokens)} help={metricDefinitions.output} markerClassName="bg-tok-output" />
        <MetricCard label="Cache read" value={formatTokens(categories.cacheRead)} subValue={formatShare(categories.cacheRead, task.totalTokens)} help={metricDefinitions.cacheRead} markerClassName="bg-tok-cache-read" />
        <MetricCard label="Cache write" value={formatTokens(categories.cacheWrite)} subValue={formatShare(categories.cacheWrite, task.totalTokens)} help={metricDefinitions.cacheWrite} markerClassName="bg-tok-cache-write" />
        <MetricCard
          label="Duration"
          value={formatDuration(task.durationMs)}
          subValue={task.durationSource}
          help={task.durationSource === 'reported' ? metricDefinitions.durationReported : metricDefinitions.durationDerived}
        />
        <MetricCard label="Tool calls" value={formatTokens(task.toolCallCount)} help={metricDefinitions.toolCalls} />
        <MetricCard label="Model requests" value={formatTokens(task.modelRequestCount)} help={metricDefinitions.modelRequests} />
        <MetricCard label="Skill" value={task.skillNames.join(', ') || '-'} />
      </MetricGrid>
      <Text className="text-xs text-content-muted">
        Session-level auxiliary requests are not included in task totals.{' '}
        <Link href={`${sessionHref(sessionKey)}#reconciliation`} className="text-primary underline">
          See the session reconciliation
        </Link>
        .
      </Text>

      {task.steps.length === 0 ? (
        <EmptyState title="No step data" description="This task has no model requests." />
      ) : (
        <StepsSection
          steps={chartSteps}
          causalBuckets={task.causalBuckets}
          notices={<StepNotices task={task} />}
          details={
            <Section title="Step details">
              <StepList steps={task.steps} />
            </Section>
          }
        />
      )}

      <Section title="Token breakdown">
        <TokenBreakdown values={categories} />
        <Text className="text-xs font-medium text-content-secondary">By model</Text>
        <BreakdownTable
          firstColumn="Model"
          totalTokens={task.totalTokens}
          rows={[
            ...Object.entries(task.usageByModel).map(([model, usage]) => ({ key: model, label: model, usage })),
            { key: '__total', label: 'Total', usage: task.usage, isTotal: true },
          ]}
        />
        <Text className="text-xs font-medium text-content-secondary">By agent</Text>
        <BreakdownTable
          firstColumn="Agent"
          totalTokens={task.totalTokens}
          rows={[
            ...task.usageByAgent.map((a) => ({ key: a.agentKey, label: a.label, usage: a.usage })),
            { key: '__total', label: 'Total', usage: task.usage, isTotal: true },
          ]}
        />
      </Section>

      <Section title="Execution timeline">
        <Timeline events={task.timeline} showAll={showAllEvents} showAllHref={`${taskHref(sessionKey, task.ordinal)}?timeline=all`} />
      </Section>
    </>
  );
}
