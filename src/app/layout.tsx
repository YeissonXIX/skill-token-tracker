import type { Metadata } from 'next';
import '@/globals.css';
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';
import { cssVariables } from '@/theme/tokens';
import RnwRegistry from './registry';

// Server-rendered copy of the token CSS variables so the first paint is already themed.
// The Gluestack provider injects the same values on the client.
const tokenCss = `:root,.dark{${Object.entries(cssVariables)
  .map(([name, value]) => `${name}:${value}`)
  .join(';')}}body{margin:0;background:rgb(var(--background));color:rgb(var(--foreground))}`;

export const metadata: Metadata = {
  title: 'Skill Token Tracker',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" style={{ colorScheme: 'dark' }}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: tokenCss }} />
      </head>
      <body>
        <RnwRegistry>
          <GluestackUIProvider mode="dark">{children}</GluestackUIProvider>
        </RnwRegistry>
      </body>
    </html>
  );
}
