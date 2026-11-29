import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { InfoTooltip } from './InfoTooltip';

export interface MetricCardProps {
  label: string;
  value: string;
  /** Secondary line, e.g. a percentage or a comparison. */
  subValue?: string;
  /** Tooltip text shown next to the label. */
  help?: string;
  /** Color of a small leading marker (CSS class such as "bg-tok-input"). */
  markerClassName?: string;
}

export function MetricCard({ label, value, subValue, help, markerClassName }: MetricCardProps) {
  return (
    <Box className="gap-1 rounded-lg border border-border bg-surface px-3 py-3">
      <HStack space="xs" className="items-center">
        {markerClassName ? <Box className={`h-2 w-2 rounded-full ${markerClassName}`} /> : null}
        <Text className="text-xs text-content-secondary">{label}</Text>
        {help ? <InfoTooltip text={help} label={`About: ${label}`} /> : null}
      </HStack>
      <Text className="text-xl font-semibold text-foreground">{value}</Text>
      {subValue ? <Text className="text-xs text-content-muted">{subValue}</Text> : null}
    </Box>
  );
}
