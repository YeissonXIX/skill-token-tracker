import { CardsSkeleton, ChartSkeleton, TableSkeleton } from '@/components/Skeletons';

export default function Loading() {
  return (
    <>
      <CardsSkeleton count={9} />
      <ChartSkeleton height={280} />
      <TableSkeleton rows={6} columns={6} />
    </>
  );
}
