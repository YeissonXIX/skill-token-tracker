import { Box } from '@/components/ui/box';
import { Skeleton } from '@/components/ui/skeleton';
import { MetricGrid } from './MetricGrid';

export interface CardsSkeletonProps {
  count?: number;
}

export function CardsSkeleton({ count = 4 }: CardsSkeletonProps) {
  return (
    <MetricGrid>
      {Array.from({ length: count }, (_, i) => (
        <Box key={i} className="gap-2 rounded-lg border border-border bg-surface px-3 py-3">
          <Skeleton variant="rounded" className="h-3 w-20" />
          <Skeleton variant="rounded" className="h-6 w-28" />
        </Box>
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
    <Box className="rounded-lg border border-border bg-surface">
      {Array.from({ length: rows }, (_, r) => (
        <Box key={r} className="flex-row gap-4 border-b border-border px-3 py-3">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} variant="rounded" className="h-4 flex-1" />
          ))}
        </Box>
      ))}
    </Box>
  );
}

export interface ChartSkeletonProps {
  height?: number;
}

export function ChartSkeleton({ height = 240 }: ChartSkeletonProps) {
  return (
    <Box className="rounded-lg border border-border bg-surface p-3">
      <Skeleton variant="rounded" style={{ height }} className="w-full" />
    </Box>
  );
}
