import type { ReactNode } from 'react';

export interface MetricGridProps {
  children: ReactNode;
}

/** Responsive grid of MetricCards (2 columns on phones, up to 4 on desktop). */
export function MetricGrid({ children }: MetricGridProps) {
  return <div className="grid w-full grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{children}</div>;
}
