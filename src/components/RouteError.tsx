'use client';

import { Button, ButtonText } from '@/components/ui/button';
import { ErrorState } from './ErrorState';

export interface RouteErrorProps {
  error: Error;
  reset: () => void;
}

/** Body of every route-level error.tsx. */
export function RouteError({ error, reset }: RouteErrorProps) {
  return (
    <ErrorState
      message={error.message || 'The page could not be loaded.'}
      retry={
        <Button size="sm" variant="outline" onPress={reset}>
          <ButtonText>Try again</ButtonText>
        </Button>
      }
    />
  );
}
