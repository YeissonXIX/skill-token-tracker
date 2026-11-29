import Link from 'next/link';
import type { ReactNode } from 'react';
import { InfoTooltip } from './InfoTooltip';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export type SortDirection = 'asc' | 'desc';

export interface SortState {
  key: string;
  direction: SortDirection;
}

export interface DataTableColumn<T> {
  key: string;
  header: string;
  /** Tooltip next to the header label. */
  help?: string;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right';
  sortable?: boolean;
  /** Tailwind width class, e.g. "w-32". */
  widthClassName?: string;
}

export interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  /** Current sort (controlled). */
  sort?: SortState;
  /** Client-side sorting. */
  onSortChange?: (sort: SortState) => void;
  /** Server-side sorting: URL for sorting by a column. Preferred in server components. */
  sortHref?: (sort: SortState) => string;
  /** Client-side row click. */
  onRowClick?: (row: T) => void;
  /** Rendered instead of the table when `rows` is empty. */
  emptyState?: ReactNode;
}

function nextSort(current: SortState | undefined, key: string): SortState {
  return current?.key === key && current.direction === 'desc'
    ? { key, direction: 'asc' }
    : { key, direction: 'desc' };
}

/** Compact table. Works in server components (use `sortHref`) and client components. */
export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  sort,
  onSortChange,
  sortHref,
  onRowClick,
  emptyState,
}: DataTableProps<T>) {
  if (rows.length === 0 && emptyState) return <>{emptyState}</>;

  const headerCell = (column: DataTableColumn<T>): ReactNode => {
    const active = sort?.key === column.key;
    const indicator = active ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : '';
    const label = `${column.header}${indicator}`;
    const labelClass = `text-xs font-medium ${active ? 'text-foreground' : 'text-content-secondary'}`;
    if (!column.sortable || (!sortHref && !onSortChange)) {
      return <span className={labelClass}>{label}</span>;
    }
    const target = nextSort(sort, column.key);
    if (sortHref) {
      return (
        <Link href={sortHref(target)} className={labelClass}>
          {label}
        </Link>
      );
    }
    return (
      <button
        type="button"
        className={`${labelClass} cursor-pointer`}
        onClick={() => onSortChange?.(target)}
      >
        {label}
      </button>
    );
  };

  return (
    <div className="w-full overflow-x-auto rounded-lg border border-border bg-surface">
      <Table>
        <TableHeader>
          <TableRow className="bg-elevated hover:bg-elevated">
            {columns.map((column) => (
              <TableHead
                key={column.key}
                className={`h-auto px-3 py-2 ${column.align === 'right' ? 'text-right whitespace-nowrap' : 'text-left'} ${column.widthClassName ?? ''}`}
                aria-sort={
                  sort?.key === column.key
                    ? sort.direction === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
              >
                <span className={`inline-flex items-center gap-1 ${column.align === 'right' ? 'justify-end' : ''}`}>
                  {headerCell(column)}
                  {column.help ? <InfoTooltip text={column.help} label={`About: ${column.header}`} /> : null}
                </span>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={getRowKey(row)}
              className={onRowClick ? 'cursor-pointer hover:bg-elevated' : 'hover:bg-transparent'}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((column) => (
                <TableCell
                  key={column.key}
                  className={`px-3 py-2 text-base text-foreground ${column.align === 'right' ? 'text-right tabular-nums whitespace-nowrap' : 'text-left'}`}
                >
                  {column.render(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
