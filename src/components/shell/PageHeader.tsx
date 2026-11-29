import type { ReactNode } from 'react';
import { Box } from '@/components/ui/box';
import { Heading } from '@/components/ui/heading';
import { Text } from '@/components/ui/text';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Right-side slot for buttons, filters, badges. */
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <Box className="flex-row flex-wrap items-start justify-between gap-3">
      <Box className="min-w-0 flex-1 gap-0.5">
        <Heading size="xl" className="text-foreground">
          {title}
        </Heading>
        {subtitle ? <Text className="text-sm text-content-secondary">{subtitle}</Text> : null}
      </Box>
      {actions ? <Box className="flex-row items-center gap-2">{actions}</Box> : null}
    </Box>
  );
}
