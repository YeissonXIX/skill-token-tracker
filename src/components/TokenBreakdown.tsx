import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { formatShare, formatTokens } from '@/lib/format';
import { tokenCategoryLabels, tokenCategoryOrder, type TokenCategory } from '@/theme/tokens';
import { InfoTooltip } from './InfoTooltip';
import { metricDefinitions } from './metric-definitions';

export type TokenCategoryValues = Record<TokenCategory, number>;

export interface TokenBreakdownProps {
  values: TokenCategoryValues;
}

export const tokenBarClasses: Record<TokenCategory, string> = {
  input: 'bg-tok-input',
  output: 'bg-tok-output',
  cacheRead: 'bg-tok-cache-read',
  cacheWrite: 'bg-tok-cache-write',
};

const help: Record<TokenCategory, string> = {
  input: metricDefinitions.input,
  output: metricDefinitions.output,
  cacheRead: metricDefinitions.cacheRead,
  cacheWrite: metricDefinitions.cacheWrite,
};

/** One stacked bar of the 4 token categories plus legend rows; the largest is highlighted. */
export function TokenBreakdown({ values }: TokenBreakdownProps) {
  const total = tokenCategoryOrder.reduce((sum, key) => sum + values[key], 0);
  const largest = tokenCategoryOrder.reduce<TokenCategory>(
    (best, key) => (values[key] > values[best] ? key : best),
    'input',
  );

  return (
    <Box className="gap-3 rounded-lg border border-border bg-surface p-3">
      <Box className="h-3 w-full flex-row overflow-hidden rounded-sm bg-elevated">
        {tokenCategoryOrder.map((key) =>
          values[key] > 0 && total > 0 ? (
            <Box
              key={key}
              className={tokenBarClasses[key]}
              style={{ width: `${(values[key] / total) * 100}%` }}
            />
          ) : null,
        )}
      </Box>
      <Box className="gap-1">
        {tokenCategoryOrder.map((key) => {
          const isLargest = total > 0 && key === largest;
          return (
            <HStack
              key={key}
              className={`items-center justify-between gap-3 rounded-md px-2 py-1 ${isLargest ? 'bg-elevated' : ''}`}
            >
              <HStack space="sm" className="items-center">
                <Box className={`h-2.5 w-2.5 rounded-sm ${tokenBarClasses[key]}`} />
                <Text className={`text-sm ${isLargest ? 'font-medium text-foreground' : 'text-content-secondary'}`}>
                  {tokenCategoryLabels[key]}
                </Text>
                <InfoTooltip text={help[key]} label={`About: ${tokenCategoryLabels[key]}`} />
              </HStack>
              <HStack space="md" className="items-center">
                <Text className="text-sm tabular-nums text-foreground">{formatTokens(values[key])}</Text>
                <Text className="w-14 text-right text-xs tabular-nums text-content-muted">
                  {formatShare(values[key], total)}
                </Text>
              </HStack>
            </HStack>
          );
        })}
      </Box>
    </Box>
  );
}
