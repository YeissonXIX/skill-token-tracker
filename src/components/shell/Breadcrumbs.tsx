import Link from 'next/link';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface BreadcrumbsProps {
  items: readonly BreadcrumbItem[];
}

export function Breadcrumbs({ items }: BreadcrumbsProps) {
  return (
    <Box className="flex-row flex-wrap items-center gap-1.5" aria-label="Breadcrumb">
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <Box key={`${index}-${item.label}`} className="flex-row items-center gap-1.5">
            {item.href && !isLast ? (
              <Link href={item.href}>
                <Text className="text-xs text-content-secondary">{item.label}</Text>
              </Link>
            ) : (
              <Text className={`text-xs ${isLast ? 'text-foreground' : 'text-content-secondary'}`}>
                {item.label}
              </Text>
            )}
            {isLast ? null : <Text className="text-xs text-content-muted">/</Text>}
          </Box>
        );
      })}
    </Box>
  );
}
