'use client';

import { useMemo, useState, type ReactNode } from 'react';
import type { CausalBucket } from '@/core/domain/types';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { InfoTooltip } from '@/components/InfoTooltip';
import { StepBarChart } from '@/components/StepBarChart';
import { metricDefinitions } from '@/components/metric-definitions';
import { buildCausalRows, buildStackedRows, type ChartStep, type StepGrouping } from '@/lib/step-chart';

type Measure = 'requests' | 'caused';

export interface StepsSectionProps {
  steps: ChartStep[];
  causalBuckets: CausalBucket[];
  /** Notices rendered above the chart (segmentation banner, "No marker" list). */
  notices: ReactNode;
  /** Expandable per-step details rendered below the chart. */
  details: ReactNode;
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; help?: string }>;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <Box className="flex-row items-center gap-2" aria-label={label}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Box key={option.value} className="flex-row items-center gap-1">
            <Button
              size="sm"
              variant={active ? 'default' : 'outline'}
              onPress={() => onChange(option.value)}
              aria-selected={active}
            >
              <ButtonText>{option.label}</ButtonText>
            </Button>
            {option.help ? <InfoTooltip text={option.help} label={`About: ${option.label}`} /> : null}
          </Box>
        );
      })}
    </Box>
  );
}

export function StepsSection({ steps, causalBuckets, notices, details }: StepsSectionProps) {
  const [measure, setMeasure] = useState<Measure>('requests');
  const [grouping, setGrouping] = useState<StepGrouping>('occurrences');
  const stacked = useMemo(() => buildStackedRows(steps, grouping), [steps, grouping]);
  const causal = useMemo(() => buildCausalRows(steps, causalBuckets, grouping), [steps, causalBuckets, grouping]);

  return (
    <Box className="gap-3">
      <Box className="flex-row flex-wrap items-center justify-between gap-3">
        <Text className="text-sm font-semibold text-foreground">Token consumption by step</Text>
        <Box className="flex-row flex-wrap items-center gap-4">
          <Segmented
            label="Measure"
            value={measure}
            onChange={setMeasure}
            options={[
              { value: 'requests', label: 'Requests during step', help: metricDefinitions.requestsDuringStep },
              { value: 'caused', label: 'Caused by step', help: metricDefinitions.causedByStep },
            ]}
          />
          <Segmented
            label="Grouping"
            value={grouping}
            onChange={setGrouping}
            options={[
              { value: 'occurrences', label: 'Occurrences' },
              { value: 'grouped', label: 'Grouped by step' },
            ]}
          />
        </Box>
      </Box>
      {notices}
      {measure === 'requests' ? (
        <StepBarChart rows={stacked} />
      ) : (
        <StepBarChart mode="single" valueLabel="Tokens caused by step (estimated)" rows={causal} />
      )}
      {details}
    </Box>
  );
}
