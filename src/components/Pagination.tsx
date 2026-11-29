import Link from 'next/link';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';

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
    const classes = `rounded-md border border-border px-2.5 py-1 ${enabled ? 'bg-surface' : 'opacity-40'}`;
    const text = <Text className="text-xs text-foreground">{label}</Text>;
    if (!enabled || (!hrefForPage && !onChange)) return <Box className={classes}>{text}</Box>;
    if (hrefForPage) {
      return (
        <Link href={hrefForPage(target)}>
          <Box className={classes}>{text}</Box>
        </Link>
      );
    }
    return (
      <Box
        role="button"
        className={`${classes} cursor-pointer`}
        {...({ onClick: () => onChange?.(target) } as object)}
      >
        {text}
      </Box>
    );
  };

  return (
    <Box className="flex-row items-center justify-between gap-3">
      <Text className="text-xs text-content-secondary">
        {from}-{to} of {totalItems}
      </Text>
      <Box className="flex-row items-center gap-2">
        {control('Previous', page - 1, page > 1)}
        <Text className="text-xs text-content-secondary">
          Page {page} of {totalPages}
        </Text>
        {control('Next', page + 1, page < totalPages)}
      </Box>
    </Box>
  );
}
