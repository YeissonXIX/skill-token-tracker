import type { TokenUsage } from '@/core/domain/types';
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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
      {tokenCategoryOrder.map((key) => (
        <div key={key} className="flex items-center gap-1">
          <span className={`size-2 rounded-sm ${tokenBarClasses[key]}`} />
          <span className="text-[11px] text-content-muted">{tokenCategoryLabels[key]}</span>
          <span className="text-[11px] tabular-nums text-content-secondary">{formatTokens(values[key])}</span>
        </div>
      ))}
    </div>
  );
}
