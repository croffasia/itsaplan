'use client';

import { Bot } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { cn } from '@/lib/utils';
import WorkflowNodeMenu from './WorkflowNodeMenu';
import WorkflowStepStatus from './WorkflowStepStatus';
import type { StepData, StepStatus } from './useWorkflows';

// `agentName` and `status` are added for display: the agent's name, and how the open run
// went at this step. Neither is saved.
export type WorkflowStepNodeType = Node<
  StepData & { agentName?: string; status?: StepStatus },
  'step'
>;

export default function WorkflowStepNode({ id, data, selected }: NodeProps<WorkflowStepNodeType>) {
  const t = useTranslations('zuna.workflows.inspector');
  return (
    <div
      className={cn(
        'w-[220px] rounded-[10px] border bg-card px-3 py-2.5 shadow-xs',
        selected && 'border-ring ring-1 ring-ring',
      )}
    >
      <Handle type="target" position={Position.Left} id="in" />
      <div className="flex items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
          <Bot className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-sm font-medium">
            {data.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">{data.agentName ?? t('noAgent')}</p>
        </div>
        {data.status && <WorkflowStepStatus status={data.status} />}
        <WorkflowNodeMenu nodeId={id} />
      </div>
      {data.task && (
        <p dir="auto" className="mt-2 line-clamp-2 text-xs text-muted-foreground">
          {data.task}
        </p>
      )}
      <Handle type="source" position={Position.Right} id="next" />
      <Handle type="source" position={Position.Bottom} id="back" className="!bg-warning" />
      <Handle
        type="target"
        position={Position.Bottom}
        id="back-in"
        className="!left-[30%] !bg-warning"
      />
    </div>
  );
}
