import type { ReactNode } from 'react';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';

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
    <Box className={`gap-1 rounded-lg border px-3 py-2 ${tones[tone]}`}>
      {title ? <Text className={`text-sm font-medium ${titleTones[tone]}`}>{title}</Text> : null}
      <Box className="gap-1">{children}</Box>
    </Box>
  );
}
