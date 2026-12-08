'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { ProjectAgent } from '@/lib/api/endpoints/agents';
import WorkflowTriggerFields from './WorkflowTriggerFields';
import type { FlowEdge, FlowNode } from './workflowFlow';
import type { StepData, TriggerData } from './useWorkflows';

const DEFAULT_ROUNDS = 3;

// Edits what is selected on the canvas: a trigger, a step, or a send back.
export default function WorkflowInspector({
  node,
  edge,
  targetName,
  agents,
  onNode,
  onEdge,
  onRemove,
}: {
  node: FlowNode | null;
  edge: FlowEdge | null;
  targetName: string | null;
  agents: ProjectAgent[];
  onNode: (patch: Partial<TriggerData> | Partial<StepData>) => void;
  onEdge: (maxRounds: number) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('zuna.workflows.inspector');
  if (!node && !edge) {
    return <p className="p-4 text-sm text-muted-foreground">{t('empty')}</p>;
  }
  const remove = (
    <Button variant="outline" size="sm" className="self-start" onClick={onRemove}>
      <Trash2 className="size-3.5" />
      {t('remove')}
    </Button>
  );

  if (edge) {
    if (edge.data?.kind !== 'back') return <div className="flex flex-col gap-4 p-4">{remove}</div>;
    return (
      <div className="flex flex-col gap-4 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="wf-rounds">{t('rounds')}</Label>
          <Input
            id="wf-rounds"
            type="number"
            min={1}
            max={10}
            value={edge.data.maxRounds ?? DEFAULT_ROUNDS}
            onChange={(e) => onEdge(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {t('sendBackHelp', { name: targetName ?? '' })}
        </p>
        {remove}
      </div>
    );
  }

  const data = node!.data;
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="space-y-1.5">
        <Label htmlFor="wf-name">{t('name')}</Label>
        <Input
          id="wf-name"
          dir="auto"
          maxLength={120}
          value={data.name}
          onChange={(e) => onNode({ name: e.target.value })}
        />
      </div>
      {node!.type === 'trigger' ? (
        <WorkflowTriggerFields data={data as TriggerData} onChange={onNode} />
      ) : (
        <>
          <div className="space-y-1.5">
            <Label>{t('agent')}</Label>
            <Select
              value={(data as StepData).agentId == null ? '' : String((data as StepData).agentId)}
              onValueChange={(v) => onNode({ agentId: Number(v) })}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t('noAgent')} />
              </SelectTrigger>
              <SelectContent>
                {agents.map((agent) => (
                  <SelectItem key={agent.id} value={String(agent.id)}>
                    {agent.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wf-task">{t('task')}</Label>
            <Textarea
              id="wf-task"
              dir="auto"
              rows={8}
              maxLength={10_000}
              value={(data as StepData).task}
              onChange={(e) => onNode({ task: e.target.value })}
            />
          </div>
        </>
      )}
      {remove}
    </div>
  );
}
