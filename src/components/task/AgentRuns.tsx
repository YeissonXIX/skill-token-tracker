import { Disclosure } from '@/components/Disclosure';
import { formatTokens } from '@/lib/format';
import type { AgentRunView } from '@/services/types';
import { CategoryValues } from './CategoryValues';
import { RequestsDisclosure } from './RequestsDisclosure';

export function AgentRunSummary({ run }: { run: AgentRunView }) {
  return (
    <div className="flex flex-col flex-1 gap-0.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-medium text-foreground">Subagent: {run.agentType ?? 'unknown'}</span>
        {run.description ? <span className="max-w-[360px] truncate text-xs text-content-secondary">{run.description}</span> : null}
        {run.model ? <span className="text-xs text-content-muted">{run.model}</span> : null}
        <span className="text-xs tabular-nums text-foreground">{formatTokens(run.totalTokens)}</span>
        <span className="text-[11px] text-content-muted">{run.modelRequestCount} request(s)</span>
      </div>
      <CategoryValues usage={run.usage} />
    </div>
  );
}

export function AgentRunsDisclosure({ runs, idPrefix }: { runs: AgentRunView[]; idPrefix: string }) {
  if (runs.length === 0) return null;
  return (
    <Disclosure
      items={runs.map((run) => ({
        id: `${idPrefix}:${run.agentId}`,
        header: <AgentRunSummary run={run} />,
        content: <RequestsDisclosure requests={run.requests} idPrefix={`${idPrefix}:${run.agentId}`} />,
      }))}
    />
  );
}
