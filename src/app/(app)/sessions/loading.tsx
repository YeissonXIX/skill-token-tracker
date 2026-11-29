import { CardsSkeleton, TableSkeleton } from '@/components/Skeletons';

export default function Loading() {
  return (
    <>
      <CardsSkeleton />
      <TableSkeleton rows={10} columns={8} />
    </>
  );
}
