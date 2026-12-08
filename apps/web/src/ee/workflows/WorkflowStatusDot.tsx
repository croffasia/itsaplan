import { cn } from '@/lib/utils';
import type { Workflow } from './useWorkflows';

export default function WorkflowStatusDot({ status }: { status: Workflow['status'] }) {
  return (
    <span
      className={cn(
        'size-2 shrink-0 rounded-full',
        status === 'active' ? 'bg-emerald-500' : 'bg-muted-foreground/40',
      )}
    />
  );
}
