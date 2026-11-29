import type { TokenUsage } from '@/core/domain/types';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { tokenBarClasses } from '@/components/TokenBreakdown';
import { formatTokens } from '@/lib/format';
import { usageToCategories } from '@/lib/usage';
import { tokenCategoryLabels, tokenCategoryOrder } from '@/theme/tokens';

export interface CategoryValuesProps {
  usage: TokenUsage;
}

/** Inline list of the 4 token categories with color dots. */
export function CategoryValues({ usage }: CategoryValuesProps) {
  const values = usageToCategories(usage);
  return (
    <Box className="flex-row flex-wrap items-center gap-x-3 gap-y-0.5">
      {tokenCategoryOrder.map((key) => (
        <Box key={key} className="flex-row items-center gap-1">
          <Box className={`h-2 w-2 rounded-sm ${tokenBarClasses[key]}`} />
          <Text className="text-[11px] text-content-muted">{tokenCategoryLabels[key]}</Text>
          <Text className="text-[11px] tabular-nums text-content-secondary">{formatTokens(values[key])}</Text>
        </Box>
      ))}
    </Box>
  );
}
