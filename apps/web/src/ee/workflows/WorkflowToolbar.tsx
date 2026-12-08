'use client';

import { useState } from 'react';
import { MoreHorizontal, Pause, Play, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WorkflowRunDialog from './WorkflowRunDialog';
import WorkflowStatusDot from './WorkflowStatusDot';
import {
  useDeleteWorkflow,
  useUpdateWorkflow,
  type Workflow,
  type WorkflowSummary,
} from './useWorkflows';

// Picks the workflow, and runs, pauses or deletes the open one.
export default function WorkflowToolbar({
  projectKey,
  list,
  workflow,
  onOpen,
  onRunStarted,
  canEdit,
  canDelete,
}: {
  projectKey: string;
  list: WorkflowSummary[];
  workflow: Workflow;
  onOpen: (id: number | null) => void;
  onRunStarted: (runId: number) => void;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const t = useTranslations('zuna.workflows');
  const tCommon = useTranslations('common');
  const remove = useDeleteWorkflow(projectKey);
  const update = useUpdateWorkflow(projectKey, workflow.id);
  const [deleting, setDeleting] = useState(false);
  const [running, setRunning] = useState(false);

  const paused = workflow.status === 'paused';
  const hasManual = workflow.graph.nodes.some(
    (node) => node.type === 'trigger' && node.data.trigger === 'manual',
  );
  const toggle = () =>
    update.mutate(
      { status: paused ? 'active' : 'paused' },
      { onSuccess: () => toast.success(paused ? t('resumed') : t('pausedToast')) },
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={String(workflow.id)} onValueChange={(v) => onOpen(Number(v))}>
        <SelectTrigger size="sm" className="w-60" aria-label={t('pick')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {list.map((one) => (
            <SelectItem key={one.id} value={String(one.id)}>
              <WorkflowStatusDot status={one.status} />
              <span dir="auto" className="truncate">
                {one.name}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {canEdit && hasManual && !paused && (
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5"
          onClick={() => setRunning(true)}
        >
          <Play className="size-3.5" />
          {t('runNow')}
        </Button>
      )}
      {(canEdit || canDelete) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="size-8 text-muted-foreground hover:text-foreground"
              aria-label={t('moreActions')}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canEdit && (
              <DropdownMenuItem className="min-h-11 sm:min-h-8" onSelect={toggle}>
                {paused ? <Play /> : <Pause />}
                {paused ? t('resume') : t('pause')}
              </DropdownMenuItem>
            )}
            {canEdit && canDelete && <DropdownMenuSeparator />}
            {canDelete && (
              <DropdownMenuItem
                className="min-h-11 sm:min-h-8"
                variant="destructive"
                onSelect={() => setDeleting(true)}
              >
                <Trash2 />
                {t('delete')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {deleting && (
        <ConfirmDialog
          title={t('delete')}
          confirmLabel={tCommon('delete')}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await remove.mutateAsync(workflow.id);
            setDeleting(false);
            onOpen(null);
            toast.success(t('deleted'));
          }}
        >
          <p className="text-sm text-muted-foreground">
            {t('deleteConfirm', { name: workflow.name })}
          </p>
        </ConfirmDialog>
      )}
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
