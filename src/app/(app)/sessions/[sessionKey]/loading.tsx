import { CardsSkeleton, TableSkeleton } from '@/components/Skeletons';

export default function Loading() {
  return (
    <>
      <CardsSkeleton count={5} />
      <TableSkeleton rows={8} columns={8} />
    </>
  );
}
