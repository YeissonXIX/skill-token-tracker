import type { ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export interface ErrorStateProps {
  message: string;
  title?: string;
  /** Retry control, e.g. a Button or a Link to the same page. */
  retry?: ReactNode;
}

export function ErrorState({ message, title = 'Something went wrong', retry }: ErrorStateProps) {
  return (
    <Alert className="border-danger/40 bg-danger/10">
      <AlertTitle className="line-clamp-none text-sm text-danger">{title}</AlertTitle>
      <AlertDescription className="text-xs text-content-secondary">
        <p>{message}</p>
        {retry ? <div className="mt-2">{retry}</div> : null}
      </AlertDescription>
    </Alert>
  );
}
