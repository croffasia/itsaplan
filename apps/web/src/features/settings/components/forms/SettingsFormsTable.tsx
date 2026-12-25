'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import SettingsFormsAgentsRow from './SettingsFormsAgentsRow';

const HEAD = 'text-xs font-medium text-muted-foreground';

// The channels a project takes requests by: the one of its agents, then `children`, the rows of
// those an edition adds.
export default function SettingsFormsTable({
  teamRef,
  agentsHint,
  children,
}: {
  teamRef: string;
  agentsHint: string;
  children?: ReactNode;
}) {
  const t = useTranslations('sections.channels.columns');
  const tCommon = useTranslations('common');
  return (
    <Table className="min-w-[820px] table-fixed">
      <colgroup>
        <col className="w-[34%]" />
        <col className="w-[11%]" />
        <col className="w-[27%]" />
        <col className="w-[12%]" />
        <col className="w-[16%]" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={HEAD}>{t('channel')}</TableHead>
          <TableHead className={HEAD}>{t('type')}</TableHead>
          <TableHead className={HEAD}>{t('details')}</TableHead>
          <TableHead className={HEAD}>{t('enabled')}</TableHead>
          <TableHead className={`${HEAD} text-end`}>{tCommon('actions')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <SettingsFormsAgentsRow teamRef={teamRef} hint={agentsHint} />
        {children}
      </TableBody>
    </Table>
  );
}
