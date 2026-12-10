'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { teamPath } from '@/utils/paths';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';

// The page with no team in the URL. It opens the first team of the list; an account
// with none has the rail's create action, or, with no workspace to create one in, is
// told who adds people to teams.
export default function ManageTeamsIndex() {
  const t = useTranslations('teams.manage');
  const tShell = useTranslations('shell');
  const router = useRouter();
  const { data } = useTeamsQuery();
  const workspaces = useWorkspacesQuery().data;
  const first = data?.[0];
  const canCreate = workspaces?.some((workspace) => workspace.canCreateTeam);

  useEffect(() => {
    if (first) router.replace(teamPath(first.workspaceSlug, first.ref));
  }, [first, router]);

  return (
    <div className="flex min-w-0 flex-1 items-center justify-center p-8">
      {data?.length === 0 &&
        workspaces &&
        (canCreate ? (
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{tShell('noTeamsTitle')}</EmptyTitle>
              <EmptyDescription>{tShell('noTeamsMemberHint')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ))}
    </div>
  );
}
