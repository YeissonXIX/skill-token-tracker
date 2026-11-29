/**
 * Single source of design tokens. Pure data: no imports, so it can be read by
 * tailwind.config.ts (Node), the Gluestack provider config and Recharts helpers.
 *
 * Colors are RGB triplets ("r g b") because Gluestack/Tailwind consume them as
 * `rgb(var(--token) / <alpha>)`.
 */

export type Rgb = string;

export const palette = {
  // Neutral surfaces
  background: '10 10 11',
  surface: '19 19 21',
  elevated: '28 28 31',
  borderSubtle: '39 39 43',
  borderStrong: '63 63 70',
  // Text
  textPrimary: '244 244 245',
  textSecondary: '168 168 176',
  textMuted: '113 113 122',
  // Accent
  primary: '59 130 246',
  primaryForeground: '255 255 255',
  // Semantic
  success: '34 197 94',
  warning: '245 158 11',
  danger: '239 68 68',
  info: '56 189 248',
} as const satisfies Record<string, Rgb>;

/**
 * Token category colors. Based on the Okabe-Ito color-blind-safe palette; cache read is
 * a desaturated green so the (usually largest) category reads as "background weight".
 */
export const tokenColors = {
  input: '86 180 233',
  output: '230 159 0',
  cacheRead: '84 140 124',
  cacheWrite: '204 121 167',
} as const satisfies Record<string, Rgb>;

export type TokenCategory = keyof typeof tokenColors;

export const tokenCategoryLabels: Record<TokenCategory, string> = {
  input: 'Input',
  output: 'Output',
  cacheRead: 'Cache read',
  cacheWrite: 'Cache write',
};

/** Order used everywhere categories are listed or stacked. */
export const tokenCategoryOrder: readonly TokenCategory[] = [
  'input',
  'output',
  'cacheRead',
  'cacheWrite',
];

export const precisionColors = {
  exact: '52 211 153',
  estimated: '251 191 36',
  unattributed: '148 163 184',
} as const satisfies Record<string, Rgb>;

export const typography = {
  fontFamily: {
    sans: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
  /** px sizes; compact scale for dense data screens. */
  fontSize: { xs: 11, sm: 12, base: 13, md: 14, lg: 16, xl: 20, '2xl': 24 },
} as const;

/** px values, 4px base. */
export const spacing = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40 } as const;

export const radii = { sm: 4, md: 6, lg: 8, full: 9999 } as const;

/** Names of the CSS variables exposed to Tailwind and Gluestack. */
export const cssVariables = {
  // Gluestack semantic names
  '--background': palette.background,
  '--foreground': palette.textPrimary,
  '--card': palette.surface,
  '--card-foreground': palette.textPrimary,
  '--popover': palette.elevated,
  '--popover-foreground': palette.textPrimary,
  '--primary': palette.primary,
  '--primary-foreground': palette.primaryForeground,
  '--secondary': palette.elevated,
  '--secondary-foreground': palette.textPrimary,
  '--muted': palette.elevated,
  '--muted-foreground': palette.textSecondary,
  '--accent': palette.elevated,
  '--accent-foreground': palette.textPrimary,
  '--destructive': palette.danger,
  '--border': palette.borderSubtle,
  '--input': palette.borderStrong,
  '--ring': palette.primary,
  '--chart-1': tokenColors.input,
  '--chart-2': tokenColors.output,
  '--chart-3': tokenColors.cacheRead,
  '--chart-4': tokenColors.cacheWrite,
  '--chart-5': palette.info,
  // Project tokens
  '--surface': palette.surface,
  '--elevated': palette.elevated,
  '--border-strong': palette.borderStrong,
  '--content-secondary': palette.textSecondary,
  '--content-muted': palette.textMuted,
  '--success': palette.success,
  '--warning': palette.warning,
  '--danger': palette.danger,
  '--info': palette.info,
  '--tok-input': tokenColors.input,
  '--tok-output': tokenColors.output,
  '--tok-cache-read': tokenColors.cacheRead,
  '--tok-cache-write': tokenColors.cacheWrite,
  '--prec-exact': precisionColors.exact,
  '--prec-estimated': precisionColors.estimated,
  '--prec-unattributed': precisionColors.unattributed,
} as const satisfies Record<string, Rgb>;

/** "86 180 233" -> "rgb(86, 180, 233)" (for Recharts / SVG). */
export function rgb(triplet: Rgb, alpha?: number): string {
  const parts = triplet.split(' ').join(', ');
  return alpha === undefined ? `rgb(${parts})` : `rgba(${parts}, ${alpha})`;
}

/** Colors for Recharts, derived from the same tokens. */
export const chartColors = {
  tokens: {
    input: rgb(tokenColors.input),
    output: rgb(tokenColors.output),
    cacheRead: rgb(tokenColors.cacheRead),
    cacheWrite: rgb(tokenColors.cacheWrite),
  } satisfies Record<TokenCategory, string>,
  precision: {
    exact: rgb(precisionColors.exact),
    estimated: rgb(precisionColors.estimated),
    unattributed: rgb(precisionColors.unattributed),
  },
  /** Single-value bars ("caused by step"). */
  single: rgb(palette.primary),
  grid: rgb(palette.borderSubtle),
  axis: rgb(palette.textMuted),
  text: rgb(palette.textSecondary),
  cursor: rgb(palette.elevated),
  tooltipBackground: rgb(palette.elevated),
  tooltipBorder: rgb(palette.borderStrong),
} as const;
