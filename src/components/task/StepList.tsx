import type { StepOccurrence } from '@/core/domain/types';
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
    <div className="flex flex-col flex-1 gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs text-content-muted">{o.ordinal + 1}</span>
        <span className="text-sm font-medium text-foreground">{o.label}</span>
        {o.skillName ? <span className="text-xs text-content-muted">{o.skillName}</span> : null}
        <PrecisionBadge precision={o.precision} />
        {stepFlags(o).map((f) => (
          <StatusBadge key={f.label} label={f.label} tone={f.tone} help={f.help} />
        ))}
        <span className="text-xs tabular-nums text-foreground">
          {formatTokens(step.totalTokens)} ({formatPercent(step.share * 100)})
        </span>
      </div>
      <CategoryValues usage={o.requestUsage} />
    </div>
  );
}

export function StepList({ steps }: { steps: StepView[] }) {
  return (
    <Disclosure
      items={steps.map((step) => ({
        id: step.occurrence.id,
        header: <StepHeader step={step} />,
        content: (
          <div className="flex flex-col gap-2">
            {step.occurrence.precisionNote ? <span className="text-xs text-content-secondary">{step.occurrence.precisionNote}</span> : null}
            <span className="text-xs font-medium text-content-secondary">Model requests ({step.requests.length})</span>
            <RequestsDisclosure requests={step.requests} idPrefix={step.occurrence.id} />
            {step.agentRuns.length > 0 ? <span className="text-xs font-medium text-content-secondary">Subagent runs ({step.agentRuns.length})</span> : null}
            <AgentRunsDisclosure runs={step.agentRuns} idPrefix={step.occurrence.id} />
          </div>
        ),
      }))}
    />
  );
}
