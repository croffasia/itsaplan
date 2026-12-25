'use client';

import Link from 'next/link';
import { Bot, ClipboardList, ListChecks } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeSectionPath, teamSectionPath } from '@/utils/paths';
import SettingsFormsMark from './SettingsFormsMark';

// The Agents channel, which every project has: it is always on and cannot be deleted.
export default function SettingsFormsAgentsRow({
  teamRef,
  hint,
}: {
  teamRef: string;
  hint: string;
}) {
  const t = useTranslations('sections.channels');
  const tApprovals = useTranslations('approvals');
  const ws = useWorkspaceSlug();
  const links = [
    {
      label: tApprovals('actions.title'),
      href: teamSectionPath(ws, teamRef, 'approvals'),
      Icon: ListChecks,
    },
    {
      label: tApprovals('openRequests'),
      // Pro's queue also has the requests of people, and opens at the agents' by this.
      href: `${homeSectionPath(ws, 'requests')}?from=agents`,
      Icon: ClipboardList,
    },
  ];
  return (
    <TableRow>
      <TableCell className="px-3 py-3 align-middle">
        <div className="flex min-w-0 items-center gap-3">
          <SettingsFormsMark icon={Bot} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{tApprovals('agentsChannel')}</p>
            <p className="text-xs whitespace-normal text-muted-foreground">{hint}</p>
          </div>
        </div>
      </TableCell>
      <TableCell className="px-3 py-3 align-middle text-sm text-muted-foreground">
        {t('types.agents')}
      </TableCell>
      <TableCell className="px-3 py-3 align-middle text-sm whitespace-normal text-muted-foreground">
        {t('decides', { name: t('rules.initiator') })}
      </TableCell>
      <TableCell className="px-3 py-3 align-middle text-sm text-muted-foreground">
        {t('always')}
      </TableCell>
      <TableCell className="px-3 py-2 align-middle">
        <div className="flex items-center justify-end gap-1">
          {links.map(({ label, href, Icon }) => (
            <Button
              key={href}
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-foreground"
              asChild
            >
              <Link href={href} title={label} aria-label={label}>
                <Icon className="size-4" />
              </Link>
            </Button>
          ))}
        </div>
      </TableCell>
    </TableRow>
  );
}
