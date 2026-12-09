'use client';

import { useTranslations } from 'next-intl';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import WorkflowListRow from './WorkflowListRow';
import type { WorkflowSummary } from './useWorkflows';

export default function WorkflowList({
  projectKey,
  workflows,
  onOpen,
}: {
  projectKey: string;
  workflows: WorkflowSummary[];
  onOpen: (id: number) => void;
}) {
  const t = useTranslations('zuna.workflows.columns');
  const tCommon = useTranslations('common');
  return (
    <Table className="min-w-[820px] table-fixed">
      <colgroup>
        <col className="w-[28%]" />
        <col className="w-[20%]" />
        <col className="w-[10%]" />
        <col className="w-[22%]" />
        <col className="w-[14%]" />
        <col className="w-[6%]" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="text-xs font-medium text-muted-foreground">{t('name')}</TableHead>
          <TableHead className="text-xs font-medium text-muted-foreground">
            {t('triggers')}
          </TableHead>
          <TableHead className="text-xs font-medium text-muted-foreground">{t('steps')}</TableHead>
          <TableHead className="text-xs font-medium text-muted-foreground">
            {t('lastRun')}
          </TableHead>
          <TableHead className="text-xs font-medium text-muted-foreground">
            {t('updated')}
          </TableHead>
          <TableHead className="text-right text-xs font-medium text-muted-foreground">
            <span className="sr-only">{tCommon('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {workflows.map((workflow) => (
          <WorkflowListRow
            key={workflow.id}
            projectKey={projectKey}
            workflow={workflow}
            onOpen={() => onOpen(workflow.id)}
          />
        ))}
      </TableBody>
    </Table>
  );
}
