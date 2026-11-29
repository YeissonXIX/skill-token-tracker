import Link from 'next/link';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface BreadcrumbsProps {
  items: readonly BreadcrumbItem[];
}

export function Breadcrumbs({ items }: BreadcrumbsProps) {
  return (
    <nav className="flex flex-wrap items-center gap-1.5" aria-label="Breadcrumb">
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <span key={`${index}-${item.label}`} className="flex items-center gap-1.5">
            {item.href && !isLast ? (
              <Link href={item.href} className="text-xs text-content-secondary hover:text-foreground">
                {item.label}
              </Link>
            ) : (
              <span className={`text-xs ${isLast ? 'text-foreground' : 'text-content-secondary'}`}>
                {item.label}
              </span>
            )}
            {isLast ? null : <span className="text-xs text-content-muted">/</span>}
          </span>
        );
      })}
    </nav>
  );
}
