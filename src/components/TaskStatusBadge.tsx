'use client';

import type { TaskStatus } from '@/core/domain/types';
import { taskStatusDefinitions, taskStatusLabels } from './metric-definitions';
import { StatusBadge, type Tone } from './StatusBadge';

const tones: Record<TaskStatus, Tone> = {
  completed: 'success',
  interrupted: 'warning',
  error: 'danger',
  in_progress: 'primary',
  unknown: 'neutral',
};

export interface TaskStatusBadgeProps {
  status: TaskStatus;
}

export function TaskStatusBadge({ status }: TaskStatusBadgeProps) {
  return (
    <StatusBadge
      label={taskStatusLabels[status]}
      tone={tones[status]}
      help={taskStatusDefinitions[status]}
    />
  );
}
