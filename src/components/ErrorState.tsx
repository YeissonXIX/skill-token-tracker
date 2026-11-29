import type { ReactNode } from 'react';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';

export interface ErrorStateProps {
  message: string;
  title?: string;
  /** Retry control, e.g. a Button or a Link to the same page. */
  retry?: ReactNode;
}

export function ErrorState({ message, title = 'Something went wrong', retry }: ErrorStateProps) {
  return (
    <Box
      className="items-start gap-1 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3"
      role="alert"
    >
      <Text className="text-sm font-medium text-danger">{title}</Text>
      <Text className="text-xs text-content-secondary">{message}</Text>
      {retry ? <Box className="mt-2">{retry}</Box> : null}
    </Box>
  );
}
