'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Icon, SearchIcon } from '@/components/ui/icon';
import { Input, InputField, InputSlot } from '@/components/ui/input';

export interface SearchInputProps {
  placeholder?: string;
  /** Query param updated on submit (server-side filtering). Default "q". */
  paramName?: string;
  /** Overrides URL navigation (client-side use / dev preview). */
  onSearch?: (value: string) => void;
  defaultValue?: string;
}

/** Search box. Submits with Enter; by default writes `?q=` and resets `page`. */
function SearchInputInner({
  placeholder = 'Search',
  paramName = 'q',
  onSearch,
  defaultValue,
}: SearchInputProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(defaultValue ?? params.get(paramName) ?? '');

  const submit = (): void => {
    if (onSearch) {
      onSearch(value);
      return;
    }
    const next = new URLSearchParams(params.toString());
    if (value) next.set(paramName, value);
    else next.delete(paramName);
    next.delete('page');
    router.push(`${pathname}?${next.toString()}`);
  };

  return (
    <Input className="w-64 border-border-strong bg-surface">
      <InputSlot className="pl-2">
        <Icon as={SearchIcon} size="sm" className="text-content-muted" />
      </InputSlot>
      <InputField
        value={value}
        onChangeText={setValue}
        onSubmitEditing={submit}
        placeholder={placeholder}
        returnKeyType="search"
        className="text-sm text-foreground"
      />
    </Input>
  );
}

/** Reads the URL, so it must sit under a Suspense boundary for static rendering. */
export function SearchInput(props: SearchInputProps) {
  return (
    <Suspense fallback={null}>
      <SearchInputInner {...props} />
    </Suspense>
  );
}
