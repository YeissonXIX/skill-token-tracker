import { vars } from 'nativewind';
import { cssVariables } from '@/theme/tokens';

// The app is dark-only. Both modes use the same token values (src/theme/tokens.ts).
export const colors = {
  light: cssVariables,
  dark: cssVariables,
};

// Config for nativewind vars() - used by provider
export const config = {
  light: vars(colors.light),
  dark: vars(colors.dark),
};
