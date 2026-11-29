'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterSelectProps {
  /** Query param updated on change (server-side filtering). */
  paramName: string;
  options: readonly FilterOption[];
  /** Label of the "no filter" option (value ""). */
  allLabel: string;
  value?: string;
  /** Overrides URL navigation (client-side use / dev preview). */
  onChange?: (value: string) => void;
}

// Radix Select does not allow an empty item value, so "no filter" is represented by a sentinel.
const ALL = '__all__';

function FilterSelectInner({ paramName, options, allLabel, value, onChange }: FilterSelectProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = value ?? params.get(paramName) ?? '';

  const change = (selected: string): void => {
    const next = selected === ALL ? '' : selected;
    if (onChange) {
      onChange(next);
      return;
    }
    const query = new URLSearchParams(params.toString());
    if (next) query.set(paramName, next);
    else query.delete(paramName);
    query.delete('page');
    router.push(`${pathname}?${query.toString()}`);
  };

  return (
    <Select value={current === '' ? ALL : current} onValueChange={change}>
      <SelectTrigger size="sm" className="w-48" aria-label={allLabel}>
        <SelectValue placeholder={allLabel} />
      </SelectTrigger>
      <SelectContent position="popper">
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Reads the URL, so it must sit under a Suspense boundary for static rendering. */
export function FilterSelect(props: FilterSelectProps) {
  return (
    <Suspense fallback={null}>
      <FilterSelectInner {...props} />
    </Suspense>
  );
}
