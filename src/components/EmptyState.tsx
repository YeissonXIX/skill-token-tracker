import type { ReactNode } from 'react';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';

export interface EmptyStateProps {
  title: string;
  description?: string;
  /** Optional action (button, link). */
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Box className="items-center gap-1 rounded-lg border border-dashed border-border-strong px-6 py-10">
      <Text className="text-sm font-medium text-foreground">{title}</Text>
      {description ? (
        <Text className="max-w-md text-center text-xs text-content-secondary">{description}</Text>
      ) : null}
      {action ? <Box className="mt-2">{action}</Box> : null}
    </Box>
  );
}
