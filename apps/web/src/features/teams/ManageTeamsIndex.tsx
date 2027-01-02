'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { teamPath } from '@/utils/paths';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import NewTeamModal from '@/components/layout/NewTeamModal';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';

// The page with no team in the URL. It opens the first team of the list; an account
// with none has the rail's create action, or its own below `lg`, where the rails are hidden.
// The rail shows the first workspace only, so where that one does not allow it the page
// offers its own action at every width. With no workspace to create one in, it is told who
// adds people to teams.
export default function ManageTeamsIndex() {
  const t = useTranslations('teams.manage');
  const tShell = useTranslations('shell');
  const router = useRouter();
  const { data } = useTeamsQuery();
  const workspaces = useWorkspacesQuery().data;
  const first = data?.[0];
  const creatable = workspaces?.find((workspace) => workspace.canCreateTeam);
  const railCreates = workspaces?.[0]?.canCreateTeam === true;
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (first) router.replace(teamPath(first.workspaceSlug, first.ref));
  }, [first, router]);

  return (
    <div className="flex min-w-0 flex-1 items-center justify-center p-8">
      {data?.length === 0 &&
        workspaces &&
        (creatable ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="text-sm text-muted-foreground">{t('empty')}</p>
            <Button
              className={railCreates ? 'lg:hidden' : undefined}
              onClick={() => setCreating(true)}
            >
              <Plus />
              {t('newTeam')}
            </Button>
          </div>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{tShell('noTeamsTitle')}</EmptyTitle>
              <EmptyDescription>{tShell('noTeamsMemberHint')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ))}
      {creating && creatable && (
        <NewTeamModal
          workspaceId={creatable.id}
          onClose={() => setCreating(false)}
          onCreated={(team) => router.push(teamPath(team.workspaceSlug, team.ref))}
        />
      )}
    </div>
  );
}
