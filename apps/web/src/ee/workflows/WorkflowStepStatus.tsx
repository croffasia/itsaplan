'use client';

import { Check, LoaderCircle, Square, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { StepStatus } from './useWorkflows';

const ICONS = {
  success: { Icon: Check, className: 'text-green-500' },
  running: { Icon: LoaderCircle, className: 'animate-spin text-foreground' },
  failed: { Icon: X, className: 'text-destructive' },
  canceled: { Icon: Square, className: 'text-muted-foreground' },
  sent_back: { Icon: Undo2, className: 'text-warning' },
};

export default function WorkflowStepStatus({ status }: { status: StepStatus }) {
  const { Icon, className } = ICONS[status];
  return <Icon strokeWidth={2.5} className={cn('size-3.5 shrink-0', className)} />;
}
