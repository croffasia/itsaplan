'use client';

import { Clock, Hand, Kanban, Webhook } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { cn } from '@/lib/utils';
import WorkflowNodeMenu from './WorkflowNodeMenu';
import type { TriggerData } from './useWorkflows';

export type WorkflowTriggerNodeType = Node<TriggerData, 'trigger'>;

const TRIGGER_ICONS = {
  manual: Hand,
  schedule: Clock,
  issue_event: Kanban,
  webhook: Webhook,
};

export default function WorkflowTriggerNode({
  id,
  data,
  selected,
}: NodeProps<WorkflowTriggerNodeType>) {
  const t = useTranslations('zuna.workflows');
  const Icon = TRIGGER_ICONS[data.trigger];
  return (
    <div
      className={cn(
        'w-[220px] rounded-[10px] border bg-card px-3 py-2.5 shadow-xs',
        selected && 'border-ring ring-1 ring-ring',
      )}
    >
      <div className="flex items-center gap-1.5">
        <p className="flex flex-1 items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          <Icon className="size-3" />
          {t(`triggerType.${data.trigger}`)}
        </p>
        <WorkflowNodeMenu nodeId={id} />
      </div>
      <p dir="auto" className="mt-1 truncate text-sm font-medium">
        {data.name}
      </p>
      {data.trigger === 'schedule' && data.cron && (
        <p dir="ltr" className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
          {data.cron}
        </p>
      )}
      <Handle type="source" position={Position.Right} id="next" />
    </div>
  );
}
