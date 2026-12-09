'use client';

import { MoreHorizontal, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { usePermissions } from '@/hooks/usePermissions';
import { useWorkflowActions } from './useWorkflowActions';
import type { WorkflowSummary } from './useWorkflows';

export default function WorkflowRowMenu({
  projectKey,
  workflow,
  onOpen,
}: {
  projectKey: string;
  workflow: WorkflowSummary;
  onOpen: () => void;
}) {
  const t = useTranslations('zuna.workflows');
  const { can } = usePermissions();
  const canEdit = can('agent_schedules', 'edit');
  const canDelete = can('agent_schedules', 'delete');
  const actions = useWorkflowActions(projectKey, workflow);

  return (
    // The row opens the workflow on click; the menu's clicks stay in the menu.
    <div className="flex justify-end" onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-11 text-muted-foreground hover:text-foreground sm:size-8"
            aria-label={t('moreActions')}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="min-h-11 sm:min-h-8" onSelect={onOpen}>
            <Pencil />
            {canEdit ? t('edit') : t('view')}
          </DropdownMenuItem>
          {canEdit && (
            <DropdownMenuItem className="min-h-11 sm:min-h-8" onSelect={actions.toggle}>
              {actions.paused ? <Play /> : <Pause />}
              {actions.paused ? t('resume') : t('pause')}
            </DropdownMenuItem>
          )}
          {canDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="min-h-11 sm:min-h-8"
                variant="destructive"
                onSelect={actions.askDelete}
              >
                <Trash2 />
                {t('delete')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {actions.dialog}
    </div>
  );
}
