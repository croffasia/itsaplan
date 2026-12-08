'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useStartWorkflow, type Workflow } from './useWorkflows';

// Starts a run through one of the workflow's manual triggers, with an input.
export default function WorkflowRunDialog({
  projectKey,
  workflow,
  onStarted,
  onClose,
}: {
  projectKey: string;
  workflow: Workflow;
  onStarted: (runId: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations('zuna.workflows');
  const tCommon = useTranslations('common');
  const start = useStartWorkflow(projectKey, workflow.id);
  const manual = workflow.graph.nodes.filter(
    (node) => node.type === 'trigger' && node.data.trigger === 'manual',
  );
  const [triggerNodeId, setTriggerNodeId] = useState(manual[0]?.id ?? '');
  const [input, setInput] = useState('');

  const submit = async () => {
    const { runId } = await start.mutateAsync({ triggerNodeId, input });
    toast.success(t('runStarted'));
    onStarted(runId);
    onClose();
  };

  return (
    <Modal title={t('runNow')} crumb={workflow.name} scope={projectKey} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {manual.length > 1 && (
          <div className="space-y-1.5">
            <Label htmlFor="wf-trigger">{t('inspector.type')}</Label>
            <Select value={triggerNodeId} onValueChange={setTriggerNodeId}>
              <SelectTrigger id="wf-trigger" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {manual.map((node) => (
                  <SelectItem key={node.id} value={node.id}>
                    {node.data.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="wf-input">{t('runInput')}</Label>
          <Textarea
            id="wf-input"
            dir="auto"
            autoFocus
            rows={5}
            maxLength={20_000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-border/50 pt-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={start.isPending}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={start.isPending}>
            {start.isPending ? t('starting') : t('start')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
