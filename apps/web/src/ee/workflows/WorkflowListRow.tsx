'use client';

import { useTranslations } from 'next-intl';
import { TableCell, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/dates';
import WorkflowRowMenu from './WorkflowRowMenu';
import WorkflowStatusDot from './WorkflowStatusDot';
import WorkflowStepStatus from './WorkflowStepStatus';
import type { WorkflowSummary } from './useWorkflows';

export default function WorkflowListRow({
  projectKey,
  workflow,
  onOpen,
}: {
  projectKey: string;
  workflow: WorkflowSummary;
  onOpen: () => void;
}) {
  const t = useTranslations('zuna.workflows');
  return (
    <TableRow
      tabIndex={0}
      className="cursor-pointer"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) onOpen();
      }}
    >
      <TableCell className="py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <WorkflowStatusDot status={workflow.status} />
          <span dir="auto" className="truncate font-medium">
            {workflow.name}
          </span>
          {workflow.status === 'paused' && (
            <span className="text-xs text-muted-foreground">{t('paused')}</span>
          )}
        </div>
      </TableCell>
      <TableCell className="truncate text-muted-foreground">
        {workflow.triggers.map((trigger) => t(`triggerType.${trigger}`)).join(', ') || '—'}
      </TableCell>
      <TableCell className="text-muted-foreground tabular-nums">
        {t('stepCount', { count: workflow.stepCount })}
      </TableCell>
      <TableCell>
        {workflow.lastRun ? (
          <div className="flex items-center gap-2">
            <WorkflowStepStatus status={workflow.lastRun.status} />
            <span className="text-sm">{t(`status.${workflow.lastRun.status}`)}</span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(workflow.lastRun.createdAt)}
            </span>
          </div>
        ) : (
          <span className="text-muted-foreground">{t('noRuns')}</span>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground">{formatDateTime(workflow.updatedAt)}</TableCell>
      <TableCell className="py-1">
        <WorkflowRowMenu projectKey={projectKey} workflow={workflow} onOpen={onOpen} />
      </TableCell>
    </TableRow>
  );
}
