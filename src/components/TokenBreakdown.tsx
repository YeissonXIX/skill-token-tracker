import { Card } from '@/components/ui/card';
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
    <Card className="gap-3 p-3 shadow-none">
      <div className="flex h-3 w-full overflow-hidden rounded-sm bg-elevated">
        {tokenCategoryOrder.map((key) =>
          values[key] > 0 && total > 0 ? (
            <div
              key={key}
              className={tokenBarClasses[key]}
              style={{ width: `${(values[key] / total) * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <div className="flex flex-col gap-1">
        {tokenCategoryOrder.map((key) => {
          const isLargest = total > 0 && key === largest;
          return (
            <div
              key={key}
              className={`flex items-center justify-between gap-3 rounded-md px-2 py-1 ${isLargest ? 'bg-elevated' : ''}`}
            >
              <div className="flex items-center gap-2">
                <span className={`size-2.5 rounded-sm ${tokenBarClasses[key]}`} />
                <span className={`text-sm ${isLargest ? 'font-medium text-foreground' : 'text-content-secondary'}`}>
                  {tokenCategoryLabels[key]}
                </span>
                <InfoTooltip text={help[key]} label={`About: ${tokenCategoryLabels[key]}`} />
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm tabular-nums text-foreground">{formatTokens(values[key])}</span>
                <span className="w-14 text-right text-xs tabular-nums text-content-muted">
                  {formatShare(values[key], total)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
