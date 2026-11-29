'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { navItems } from './nav';

export interface NavLinksProps {
  orientation: 'vertical' | 'horizontal';
}

export function NavLinks({ orientation }: NavLinksProps) {
  const pathname = usePathname();
  return (
    <Box className={orientation === 'vertical' ? 'gap-1' : 'flex-row gap-1'}>
      {navItems.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>
            <Box
              className={`rounded-md px-3 py-2 ${active ? 'bg-elevated' : 'bg-transparent'}`}
            >
              <Text
                className={`text-sm ${active ? 'font-medium text-foreground' : 'text-content-secondary'}`}
              >
                {item.label}
              </Text>
            </Box>
          </Link>
        );
      })}
    </Box>
  );
}
