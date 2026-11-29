import Link from 'next/link';
import { EmptyState } from '@/components/EmptyState';

export default function NotFound() {
  return (
    <EmptyState
      title="Not found"
      description="This session or task does not exist (it may not have been imported yet)."
      action={<Link href="/sessions" className="text-sm text-primary underline">Back to sessions</Link>}
    />
  );
}
