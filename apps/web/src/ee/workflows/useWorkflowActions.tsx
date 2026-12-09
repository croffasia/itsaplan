'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { useDeleteWorkflow, useUpdateWorkflow, type Workflow } from './useWorkflows';

// Pausing, resuming and deleting a workflow, shared by the list's row menu and the
// editor's buttons. `dialog` is the delete confirmation, rendered by the caller.
export function useWorkflowActions(
  projectKey: string,
  workflow: Pick<Workflow, 'id' | 'name' | 'status'>,
  onDeleted?: () => void,
) {
  const t = useTranslations('zuna.workflows');
  const tCommon = useTranslations('common');
  const update = useUpdateWorkflow(projectKey, workflow.id);
  const remove = useDeleteWorkflow(projectKey);
  const [deleting, setDeleting] = useState(false);
  const paused = workflow.status === 'paused';

  const toggle = () =>
    update.mutate(
      { status: paused ? 'active' : 'paused' },
      { onSuccess: () => toast.success(paused ? t('resumed') : t('pausedToast')) },
    );

  const dialog = deleting && (
    <ConfirmDialog
      title={t('delete')}
      confirmLabel={tCommon('delete')}
      onClose={() => setDeleting(false)}
      onConfirm={async () => {
        await remove.mutateAsync(workflow.id);
        setDeleting(false);
        onDeleted?.();
        toast.success(t('deleted'));
      }}
    >
      <p className="text-sm text-muted-foreground">{t('deleteConfirm', { name: workflow.name })}</p>
    </ConfirmDialog>
  );

  return { paused, toggle, toggling: update.isPending, askDelete: () => setDeleting(true), dialog };
}
