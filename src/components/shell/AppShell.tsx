import type { ReactNode } from 'react';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { NavLinks } from './NavLinks';

export const PRODUCT_NAME = 'Skill Token Tracker';

export interface AppShellProps {
  children: ReactNode;
}

/** Fixed sidebar on >= md; collapses to a top bar below. */
export function AppShell({ children }: AppShellProps) {
  return (
    <Box className="min-h-screen bg-background">
      {/* Sidebar (desktop) */}
      <Box className="fixed inset-y-0 left-0 z-10 hidden w-56 gap-6 border-r border-border bg-surface px-3 py-4 md:flex">
        <Text className="px-3 text-sm font-semibold text-foreground">{PRODUCT_NAME}</Text>
        <NavLinks orientation="vertical" />
      </Box>
      {/* Top bar (mobile) */}
      <Box className="flex-row items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2 md:hidden">
        <Text className="text-sm font-semibold text-foreground">{PRODUCT_NAME}</Text>
        <NavLinks orientation="horizontal" />
      </Box>
      <Box className="min-w-0 flex-1 md:pl-56">
        <Box className="mx-auto w-full max-w-7xl gap-4 px-4 py-5 md:px-6">{children}</Box>
      </Box>
    </Box>
  );
}
