import type { Config } from 'tailwindcss';
// @ts-expect-error nativewind/preset ships no type declarations
import nativewindPreset from 'nativewind/preset';
import { radii, typography } from './src/theme/tokens';

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

// Colors reference CSS variables set by the Gluestack provider (config.ts), which
// are generated from src/theme/tokens.ts. No color literals live here.
const config: Config = {
  darkMode: 'class',
  content: [
    './src/app/**/*.{html,js,jsx,ts,tsx,mdx}',
    './src/components/**/*.{html,js,jsx,ts,tsx,mdx}',
    './src/lib/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [nativewindPreset],
  important: 'html',
  safelist: [
    {
      pattern:
        /(bg|border|text|stroke|fill)-(foreground|card|popover|muted|destructive|border|input|ring|chart|primary|secondary|typography|background|accent)(\/\d+)?$/,
    },
  ],
  theme: {
    extend: {
      colors: {
        foreground: v('foreground'),
        background: { DEFAULT: v('background') },
        card: { DEFAULT: v('card'), foreground: v('card-foreground') },
        popover: { DEFAULT: v('popover'), foreground: v('popover-foreground') },
        muted: { DEFAULT: v('muted'), foreground: v('muted-foreground') },
        destructive: { DEFAULT: v('destructive') },
        border: v('border'),
        input: v('input'),
        ring: v('ring'),
        primary: { DEFAULT: v('primary'), foreground: v('primary-foreground') },
        secondary: { DEFAULT: v('secondary'), foreground: v('secondary-foreground') },
        accent: { DEFAULT: v('accent'), foreground: v('accent-foreground') },
        chart: { 1: v('chart-1'), 2: v('chart-2'), 3: v('chart-3'), 4: v('chart-4'), 5: v('chart-5') },
        // Project tokens
        surface: v('surface'),
        elevated: v('elevated'),
        'border-strong': v('border-strong'),
        content: { DEFAULT: v('foreground'), secondary: v('content-secondary'), muted: v('content-muted') },
        success: v('success'),
        warning: v('warning'),
        danger: v('danger'),
        info: v('info'),
        tok: {
          'input': v('tok-input'),
          'output': v('tok-output'),
          'cache-read': v('tok-cache-read'),
          'cache-write': v('tok-cache-write'),
        },
        prec: {
          exact: v('prec-exact'),
          estimated: v('prec-estimated'),
          unattributed: v('prec-unattributed'),
        },
      },
      fontFamily: {
        sans: [typography.fontFamily.sans],
        mono: [typography.fontFamily.mono],
      },
      fontSize: Object.fromEntries(
        Object.entries(typography.fontSize).map(([k, px]) => [k, `${px}px`]),
      ),
      borderRadius: Object.fromEntries(Object.entries(radii).map(([k, px]) => [k, `${px}px`])),
    },
  },
};

export default config;
