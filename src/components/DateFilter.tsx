'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Input } from '@/components/ui/input';

export interface DateFilterProps {
  /** Query param ("from" / "to"); value format YYYY-MM-DD. */
  paramName: string;
  placeholder: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function DateFilterInner({ paramName, placeholder }: DateFilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get(paramName) ?? '');

  const submit = (): void => {
    if (value && !DATE.test(value)) return;
    const next = new URLSearchParams(params.toString());
    if (value) next.set(paramName, value);
    else next.delete(paramName);
    next.delete('page');
    router.push(`${pathname}?${next.toString()}`);
  };

  return (
    <Input
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') submit();
      }}
      onBlur={submit}
      placeholder={placeholder}
      aria-label={placeholder}
      className="h-8 w-36 text-sm"
    />
  );
}

/** Date text box (YYYY-MM-DD). Applies on Enter or blur. */
export function DateFilter(props: DateFilterProps) {
  return (
    <Suspense fallback={null}>
      <DateFilterInner {...props} />
    </Suspense>
  );
}
