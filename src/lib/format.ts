const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** 1234567 -> "1,234,567"; with `compactNotation` -> "1.2M". */
export function formatTokens(value: number, compactNotation = false): string {
  return compactNotation ? compact.format(value) : integer.format(value);
}

/** Ratio in percent. `value` is 0..100 (not 0..1). */
export function formatPercent(value: number, fractionDigits = 1): string {
  if (!Number.isFinite(value)) return '-';
  return `${value.toFixed(fractionDigits)}%`;
}

/** Share of `part` in `total` as a percent string; "-" when total is 0. */
export function formatShare(part: number, total: number, fractionDigits = 1): string {
  return total > 0 ? formatPercent((part / total) * 100, fractionDigits) : '-';
}

/** ms -> "850ms", "42s", "3m 05s", "1h 02m". */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}h ${pad(minutes)}m` : `${minutes}m ${pad(seconds)}s`;
}

const dateTime = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** ISO timestamp -> "Nov 29, 2026, 16:42" (local time zone of the runtime). */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '-' : dateTime.format(date);
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** ISO timestamp -> "5 minutes ago". `now` is injectable for tests. */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '-';
  const diffSeconds = Math.round((then - now.getTime()) / 1000);
  const abs = Math.abs(diffSeconds);
  if (abs < 45) return relative.format(0, 'second');
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['minute', 60],
    ['hour', 3600],
    ['day', 86400],
    ['month', 2592000],
    ['year', 31536000],
  ];
  let chosen: [Intl.RelativeTimeFormatUnit, number] = ['minute', 60];
  for (const unit of units) {
    if (abs >= unit[1]) chosen = unit;
  }
  return relative.format(Math.round(diffSeconds / chosen[1]), chosen[0]);
}
