import type { ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export type NoticeTone = 'info' | 'warning';

const tones: Record<NoticeTone, string> = {
  info: 'border-info/40 bg-info/10',
  warning: 'border-warning/40 bg-warning/10',
};
const titleTones: Record<NoticeTone, string> = { info: 'text-info', warning: 'text-warning' };

export interface NoticeProps {
  tone: NoticeTone;
  title?: string;
  children: ReactNode;
}

export function Notice({ tone, title, children }: NoticeProps) {
  return (
    <Alert role="note" className={`px-3 py-2 ${tones[tone]}`}>
      {title ? <AlertTitle className={`line-clamp-none text-sm ${titleTones[tone]}`}>{title}</AlertTitle> : null}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
