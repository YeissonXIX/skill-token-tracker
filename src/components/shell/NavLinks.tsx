'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { navItems } from './nav';

export interface NavLinksProps {
  orientation: 'vertical' | 'horizontal';
}

export function NavLinks({ orientation }: NavLinksProps) {
  const pathname = usePathname();
  return (
    <nav className={orientation === 'vertical' ? 'flex flex-col gap-1' : 'flex gap-1'}>
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${active ? 'bg-elevated font-medium text-foreground' : 'text-content-secondary hover:text-foreground'}`}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
