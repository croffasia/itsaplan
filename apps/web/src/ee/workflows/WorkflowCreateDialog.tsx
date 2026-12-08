'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import WorkflowTriggerFields from './WorkflowTriggerFields';
import { useCreateWorkflow, type TriggerData } from './useWorkflows';

// Names a new workflow and picks how it starts. Its steps are added on the canvas.
export default function WorkflowCreateDialog({
  projectKey,
  onCreated,
  onClose,
}: {
  projectKey: string;
  onCreated: (id: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations('zuna.workflows');
  const tCommon = useTranslations('common');
  const create = useCreateWorkflow(projectKey);
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<TriggerData>({
    name: t('triggerType.manual'),
    trigger: 'manual',
  });
  const valid =
    name.trim() !== '' &&
    (trigger.trigger !== 'schedule' || !!trigger.cron?.trim()) &&
    (trigger.trigger !== 'issue_event' || (trigger.events?.length ?? 0) > 0);

  const submit = () =>
    create.mutate(
      {
        name: name.trim(),
        graph: {
          nodes: [{ id: 'trigger-1', type: 'trigger', position: { x: 0, y: 0 }, data: trigger }],
          edges: [],
        },
      },
      {
        onSuccess: (created) => {
          toast.success(t('created'));
          onCreated(created.id);
          onClose();
        },
      },
    );

  return (
    <Modal
      title={t('new')}
      description={t('dialogDescription')}
      scope={projectKey}
      onClose={onClose}
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) submit();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="wf-name">{tCommon('name')}</Label>
          <Input
            id="wf-name"
            dir="auto"
            autoFocus
            required
            maxLength={120}
            placeholder={t('namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <WorkflowTriggerFields
          data={trigger}
          onChange={(patch) => setTrigger((current) => ({ ...current, ...patch }))}
        />
        <div className="flex justify-end gap-2 border-t border-border/50 pt-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={create.isPending}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={!valid || create.isPending}>
            {create.isPending ? t('creating') : t('create')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
