import type { LucideIcon } from 'lucide-react';
import { MessagesSquareIcon } from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const navItems: readonly NavItem[] = [
  { label: 'Sessions', href: '/sessions', icon: MessagesSquareIcon },
];
