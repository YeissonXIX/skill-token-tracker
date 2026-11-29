import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { Disclosure } from '@/components/Disclosure';
import { formatTokens } from '@/lib/format';
import type { AgentRunView } from '@/services/types';
import { CategoryValues } from './CategoryValues';
import { RequestsDisclosure } from './RequestsDisclosure';

export function AgentRunSummary({ run }: { run: AgentRunView }) {
  return (
    <Box className="flex-1 gap-0.5">
      <Box className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <Text className="text-xs font-medium text-foreground">Subagent: {run.agentType ?? 'unknown'}</Text>
        {run.description ? <Text className="max-w-[360px] text-xs text-content-secondary" numberOfLines={1}>{run.description}</Text> : null}
        {run.model ? <Text className="text-xs text-content-muted">{run.model}</Text> : null}
        <Text className="text-xs tabular-nums text-foreground">{formatTokens(run.totalTokens)}</Text>
        <Text className="text-[11px] text-content-muted">{run.modelRequestCount} request(s)</Text>
      </Box>
      <CategoryValues usage={run.usage} />
    </Box>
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
