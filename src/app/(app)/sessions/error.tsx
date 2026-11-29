'use client';

import { RouteError } from '@/components/RouteError';

export default function Error(props: { error: Error; reset: () => void }) {
  return <RouteError {...props} />;
}
