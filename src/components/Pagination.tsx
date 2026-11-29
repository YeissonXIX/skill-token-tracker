import Link from 'next/link';
import { Button } from '@/components/ui/button';

export interface PaginationProps {
  /** 1-based current page. */
  page: number;
  pageSize: number;
  totalItems: number;
  /** Server-side navigation: build the URL of a page (preferred, works in server components). */
  hrefForPage?: (page: number) => string;
  /** Client-side navigation. Used when `hrefForPage` is not given. */
  onChange?: (page: number) => void;
}

export function Pagination({ page, pageSize, totalItems, hrefForPage, onChange }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const from = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalItems);

  const control = (label: string, target: number, enabled: boolean) => {
    if (!enabled || (!hrefForPage && !onChange)) {
      return (
        <Button variant="outline" size="xs" disabled>
          {label}
        </Button>
      );
    }
    if (hrefForPage) {
      return (
        <Button asChild variant="outline" size="xs">
          <Link href={hrefForPage(target)}>{label}</Link>
        </Button>
      );
    }
    return (
      <Button variant="outline" size="xs" onClick={() => onChange?.(target)}>
        {label}
      </Button>
    );
  };

  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-content-secondary">
        {from}-{to} of {totalItems}
      </span>
      <div className="flex items-center gap-2">
        {control('Previous', page - 1, page > 1)}
        <span className="text-xs text-content-secondary">
          Page {page} of {totalPages}
        </span>
        {control('Next', page + 1, page < totalPages)}
      </div>
    </div>
  );
}
