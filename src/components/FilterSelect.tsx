'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Select,
  SelectBackdrop,
  SelectContent,
  SelectIcon,
  SelectInput,
  SelectItem,
  SelectPortal,
  SelectTrigger,
} from '@/components/ui/select';
import { ChevronDownIcon, Icon } from '@/components/ui/icon';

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

function FilterSelectInner({ paramName, options, allLabel, value, onChange }: FilterSelectProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = value ?? params.get(paramName) ?? '';
  const all: FilterOption[] = [{ value: '', label: allLabel }, ...options];
  const currentLabel = all.find((o) => o.value === current)?.label ?? allLabel;

  const change = (next: string): void => {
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
    <Select selectedValue={current} initialLabel={currentLabel} onValueChange={change}>
      <SelectTrigger size="sm" className="w-48 border-border-strong bg-surface">
        <SelectInput placeholder={allLabel} className="text-sm text-foreground" />
        <SelectIcon className="mr-2" as={ChevronDownIcon} />
      </SelectTrigger>
      <SelectPortal>
        <SelectBackdrop />
        <SelectContent>
          {all.map((option) => (
            <SelectItem key={option.value} label={option.label} value={option.value} />
          ))}
        </SelectContent>
      </SelectPortal>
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
