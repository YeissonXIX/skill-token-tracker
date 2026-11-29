import { Card } from '@/components/ui/card';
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
    <Card className="gap-1 px-3 py-3 shadow-none">
      <div className="flex items-center gap-1">
        {markerClassName ? <span className={`size-2 rounded-full ${markerClassName}`} /> : null}
        <span className="text-xs text-content-secondary">{label}</span>
        {help ? <InfoTooltip text={help} label={`About: ${label}`} /> : null}
      </div>
      <p className="text-xl font-semibold text-foreground">{value}</p>
      {subValue ? <p className="text-xs text-content-muted">{subValue}</p> : null}
    </Card>
  );
}
