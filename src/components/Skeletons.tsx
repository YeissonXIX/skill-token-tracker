import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { MetricGrid } from './MetricGrid';

export interface CardsSkeletonProps {
  count?: number;
}

export function CardsSkeleton({ count = 4 }: CardsSkeletonProps) {
  return (
    <MetricGrid>
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="gap-2 px-3 py-3 shadow-none">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-28" />
        </Card>
      ))}
    </MetricGrid>
  );
}

export interface TableSkeletonProps {
  rows?: number;
  columns?: number;
}

export function TableSkeleton({ rows = 6, columns = 5 }: TableSkeletonProps) {
  return (
    <div className="rounded-lg border border-border bg-surface">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex gap-4 border-b border-border px-3 py-3">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}

export interface ChartSkeletonProps {
  height?: number;
}

export function ChartSkeleton({ height = 240 }: ChartSkeletonProps) {
  return (
    <Card className="p-3 shadow-none">
      <Skeleton style={{ height }} className="w-full" />
    </Card>
  );
}
