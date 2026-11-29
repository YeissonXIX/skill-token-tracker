import { Box } from '@/components/ui/box';
import { DateFilter } from '@/components/DateFilter';
import { EmptyState } from '@/components/EmptyState';
import { FilterSelect } from '@/components/FilterSelect';
import { LiveRefresh } from '@/components/LiveRefresh';
import { MetricCard } from '@/components/MetricCard';
import { MetricGrid } from '@/components/MetricGrid';
import { Pagination } from '@/components/Pagination';
import { SearchInput } from '@/components/SearchInput';
import { SyncButton } from '@/components/SyncButton';
import { metricDefinitions } from '@/components/metric-definitions';
import { Breadcrumbs } from '@/components/shell/Breadcrumbs';
import { PageHeader } from '@/components/shell/PageHeader';
import { SessionsTable } from '@/components/sessions/SessionsTable';
import { formatDuration, formatTokens } from '@/lib/format';
import { activeParams, parseSessionsQuery, type RawSearchParams } from '@/lib/sessions-query';
import { withQuery } from '@/lib/urls';
import { getFilterOptions, getSessionsSummary, listSessions } from '@/services/sessions';

export const dynamic = 'force-dynamic';

const SORT_OPTIONS = [
  { value: 'recent_activity', label: 'Recent activity' },
  { value: 'total_tokens', label: 'Total tokens' },
];

export default async function SessionsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const query = parseSessionsQuery(raw);
  const base = activeParams(raw);
  const page = listSessions(query);
  const summary = getSessionsSummary(query);
  const options = getFilterOptions();
  const filtered = Object.entries(base).some(([key, value]) => key !== 'sort' && value);
  const empty = page.totalItems === 0;

  return (
    <>
      <LiveRefresh active={page.items.some((s) => s.isActive)} />
      <Breadcrumbs items={[{ label: 'Sessions' }]} />
      <PageHeader
        title="Sessions"
        subtitle="Token consumption per Claude Code session."
        actions={<SyncButton />}
      />
      <MetricGrid>
        <MetricCard label="Total sessions" value={formatTokens(summary.totalSessions)} />
        <MetricCard label="Total tasks" value={formatTokens(summary.totalTasks)} />
        <MetricCard
          label="Total tokens"
          value={formatTokens(summary.totalTokens)}
          subValue={`+${formatTokens(summary.totalAuxiliaryTokens)} unattributed auxiliary`}
          help={metricDefinitions.totalTokens}
        />
        <MetricCard label="Total duration" value={formatDuration(summary.totalDurationMs)} help={metricDefinitions.durationReported} />
      </MetricGrid>
      <Box className="flex-row flex-wrap items-center gap-2">
        <SearchInput placeholder="Search title, project or id" />
        <FilterSelect paramName="project" allLabel="All projects" options={options.projects.map((p) => ({ value: p, label: p }))} />
        <FilterSelect paramName="provider" allLabel="All providers" options={options.providers.map((p) => ({ value: p, label: p }))} />
        <FilterSelect paramName="model" allLabel="All models" options={options.models.map((m) => ({ value: m, label: m }))} />
        <DateFilter paramName="from" placeholder="From YYYY-MM-DD" />
        <DateFilter paramName="to" placeholder="To YYYY-MM-DD" />
        <FilterSelect paramName="sort" allLabel="Recent activity" options={SORT_OPTIONS.slice(1)} />
      </Box>
      {empty ? (
        <EmptyState
          title={filtered ? 'No sessions match these filters' : 'No sessions yet'}
          description={
            filtered
              ? 'Try removing a filter or changing the search text.'
              : 'Skill Token Tracker reads Claude Code transcripts from ~/.claude/projects. Run a Claude Code session, then sync.'
          }
          action={<SyncButton />}
        />
      ) : (
        <>
          <SessionsTable sessions={page.items} />
          <Pagination
            page={page.page}
            pageSize={page.pageSize}
            totalItems={page.totalItems}
            hrefForPage={(p) => withQuery('/sessions', { ...base, page: p > 1 ? String(p) : undefined })}
          />
        </>
      )}
    </>
  );
}
