'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SearchIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';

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

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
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
    <form role="search" onSubmit={submit} className="relative w-64">
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-content-muted"
        aria-hidden
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 pl-8 text-sm"
      />
    </form>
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
