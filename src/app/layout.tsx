import type { Metadata } from 'next';
import '@/globals.css';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cssVariables } from '@/theme/tokens';

// Color tokens (src/theme/tokens.ts) as CSS variables, server-rendered so the first paint is themed.
// src/globals.css maps them to Tailwind colors. The app is dark-only.
const tokenCss = `:root{${Object.entries(cssVariables)
  .map(([name, value]) => `${name}:${value}`)
  .join(';')}}`;

export const metadata: Metadata = {
  title: 'Skill Token Tracker',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <style dangerouslySetInnerHTML={{ __html: tokenCss }} />
      </head>
      <body>
        <TooltipProvider delayDuration={150}>{children}</TooltipProvider>
      </body>
    </html>
  );
}
