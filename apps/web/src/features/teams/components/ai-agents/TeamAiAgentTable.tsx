import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const HEAD = 'text-xs font-medium text-muted-foreground';
const COLUMNS = ['w-[24%]', 'w-[20%]', 'w-[17%]', 'w-[23%]', 'w-[8%]', 'w-[8%]'];
const COLUMNS_WITH_TEAM = [
  'w-[18%]',
  'w-[12%]',
  'w-[17%]',
  'w-[15%]',
  'w-[20%]',
  'w-[8%]',
  'w-[10%]',
];

// The agents of one team, or under Home of several, with a Team column (`withTeam`).
export function TeamAiAgentTable({
  canEditDefaults,
  withTeam = false,
  children,
}: {
  canEditDefaults: boolean;
  withTeam?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('teams.agents');
  const tCommon = useTranslations('common');

  return (
    <Table className={`${withTeam ? 'min-w-[1140px]' : 'min-w-[1000px]'} table-fixed`}>
      <colgroup>
        {(withTeam ? COLUMNS_WITH_TEAM : COLUMNS).map((width, i) => (
          <col key={i} className={width} />
        ))}
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={HEAD}>{t('agent')}</TableHead>
          {withTeam && <TableHead className={HEAD}>{t('home.team')}</TableHead>}
          <TableHead className={HEAD}>{t('projects')}</TableHead>
          <TableHead className={HEAD}>{t('columns.triggers')}</TableHead>
          <TableHead className={HEAD}>{t('columns.configuration')}</TableHead>
          <TableHead className={HEAD}>
            <Tooltip>
              <TooltipTrigger className="cursor-help underline decoration-dotted underline-offset-4">
                {t('projectDefaultsColumn')}
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                {t(canEditDefaults ? 'projectDefaultsHint' : 'projectDefaultsReadOnly')}
              </TooltipContent>
            </Tooltip>
          </TableHead>
          <TableHead className={`text-end ${HEAD}`}>{tCommon('actions')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  );
}
