import type { StepOccurrence } from '@/core/domain/types';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { Disclosure } from '@/components/Disclosure';
import { PrecisionBadge } from '@/components/PrecisionBadge';
import { StatusBadge } from '@/components/StatusBadge';
import { formatPercent, formatTokens } from '@/lib/format';
import type { StepView } from '@/services/types';
import { AgentRunsDisclosure } from './AgentRuns';
import { CategoryValues } from './CategoryValues';
import { RequestsDisclosure } from './RequestsDisclosure';

export function stepFlags(o: StepOccurrence): Array<{ label: string; tone: 'neutral' | 'warning' | 'info'; help?: string }> {
  const flags: Array<{ label: string; tone: 'neutral' | 'warning' | 'info'; help?: string }> = [];
  if (o.isRepeat) flags.push({ label: 'Repeat', tone: 'neutral', help: 'This step already occurred earlier in the task.' });
  if (o.isOutOfOrder) flags.push({ label: 'Out of order', tone: 'warning', help: 'Declared earlier than a step that already ran.' });
  if (o.isUndeclared) flags.push({ label: 'Undeclared', tone: 'warning', help: 'The marker id is not declared in the skill that was loaded.' });
  if (o.stepIds.length > 1) flags.push({ label: 'Combined', tone: 'info', help: 'Several steps were announced in one request; their tokens are not split.' });
  if (o.possibleUnmarkedStepIds.length > 0) {
    flags.push({
      label: `May include: ${o.possibleUnmarkedStepIds.join(', ')}`,
      tone: 'warning',
      help: 'Declared steps without a marker. Their work, if any, is counted inside this step.',
    });
  }
  return flags;
}

function StepHeader({ step }: { step: StepView }) {
  const o = step.occurrence;
  return (
    <Box className="flex-1 gap-1">
      <Box className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <Text className="text-xs text-content-muted">{o.ordinal + 1}</Text>
        <Text className="text-sm font-medium text-foreground">{o.label}</Text>
        {o.skillName ? <Text className="text-xs text-content-muted">{o.skillName}</Text> : null}
        <PrecisionBadge precision={o.precision} />
        {stepFlags(o).map((f) => (
          <StatusBadge key={f.label} label={f.label} tone={f.tone} help={f.help} />
        ))}
        <Text className="text-xs tabular-nums text-foreground">
          {formatTokens(step.totalTokens)} ({formatPercent(step.share * 100)})
        </Text>
      </Box>
      <CategoryValues usage={o.requestUsage} />
    </Box>
  );
}

export function StepList({ steps }: { steps: StepView[] }) {
  return (
    <Disclosure
      items={steps.map((step) => ({
        id: step.occurrence.id,
        header: <StepHeader step={step} />,
        content: (
          <Box className="gap-2">
            {step.occurrence.precisionNote ? <Text className="text-xs text-content-secondary">{step.occurrence.precisionNote}</Text> : null}
            <Text className="text-xs font-medium text-content-secondary">Model requests ({step.requests.length})</Text>
            <RequestsDisclosure requests={step.requests} idPrefix={step.occurrence.id} />
            {step.agentRuns.length > 0 ? <Text className="text-xs font-medium text-content-secondary">Subagent runs ({step.agentRuns.length})</Text> : null}
            <AgentRunsDisclosure runs={step.agentRuns} idPrefix={step.occurrence.id} />
          </Box>
        ),
      }))}
    />
  );
}
