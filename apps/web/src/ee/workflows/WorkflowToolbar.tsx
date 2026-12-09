'use client';

import { useState } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import WorkflowRunDialog from './WorkflowRunDialog';
import { useWorkflowActions } from './useWorkflowActions';
import type { Workflow } from './useWorkflows';

// Runs, pauses or deletes the open workflow.
export default function WorkflowToolbar({
  projectKey,
  workflow,
  onDeleted,
  onRunStarted,
  canEdit,
  canDelete,
}: {
  projectKey: string;
  workflow: Workflow;
  onDeleted: () => void;
  onRunStarted: (runId: number) => void;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const t = useTranslations('zuna.workflows');
  const actions = useWorkflowActions(projectKey, workflow, onDeleted);
  const [running, setRunning] = useState(false);
  const hasManual = workflow.graph.nodes.some(
    (node) => node.type === 'trigger' && node.data.trigger === 'manual',
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canDelete && (
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          onClick={actions.askDelete}
        >
          <Trash2 className="size-3.5" />
          {t('delete')}
        </Button>
      )}
      {canEdit && (
        <Button size="sm" variant="outline" disabled={actions.toggling} onClick={actions.toggle}>
          {actions.paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          {actions.paused ? t('resume') : t('pause')}
        </Button>
      )}
      {canEdit && hasManual && !actions.paused && (
        <Button size="sm" onClick={() => setRunning(true)}>
          <Play className="size-3.5" />
          {t('runNow')}
        </Button>
      )}
      {actions.dialog}
      {running && (
        <WorkflowRunDialog
          projectKey={projectKey}
          workflow={workflow}
          onStarted={onRunStarted}
          onClose={() => setRunning(false)}
        />
      )}
    </div>
  );
}
