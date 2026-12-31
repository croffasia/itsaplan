'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { usePaging } from '@/hooks/usePaging';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspaceMembersQuery } from '@/services/workspaces.service';
import ListPager from '@/components/common/ListPager';
import LoadFailed from '@/components/common/page/LoadFailed';
import MembersEmptyState from '@/components/common/page/MembersEmptyState';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import WorkspaceMemberRow from './WorkspaceMemberRow';

export default function WorkspaceMembersSection({ workspaceId }: { workspaceId: number }) {
  const t = useTranslations('teams.workspace');
  const { data: session } = useSession();
  const { search, setSearch, term } = useSearchTerm();
  const paging = usePaging();
  const [opened, setOpened] = useState<string | null>(null);
  const teamsQuery = useTeamsQuery();
  const membersQuery = useWorkspaceMembersQuery(workspaceId, { search: term, ...paging.params });
  const options = teamsQuery.data?.filter((team) => team.workspaceId === workspaceId) ?? [];
  const counts = new Map<string, number>();
  for (const { name } of options) {
    const key = name.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const teams = options.map((team) =>
    counts.get(team.name.toLowerCase()) === 1
      ? team
      : { ...team, name: `(${team.ref}) ${team.name}` },
  );
  const members = membersQuery.data?.items ?? [];
  const total = membersQuery.data?.total ?? 0;

  function onSearchChange(value: string) {
    setOpened(null);
    setSearch(value);
    paging.reset();
  }

  let content: ReactNode;
  if (membersQuery.isLoadingError || teamsQuery.isLoadingError) {
    content = (
      <LoadFailed
        onRetry={() => {
          void membersQuery.refetch();
          void teamsQuery.refetch();
        }}
      />
    );
  } else if (membersQuery.isPending || teamsQuery.isPending) {
    content = <ListSkeleton rows={4} rowClassName="h-14" />;
  } else if (!members.length) {
    content = <MembersEmptyState kind="human" searching={term !== undefined} noAgents={null} />;
  } else {
    content = (
      <ul className="divide-y rounded-xl border">
        {members.map((member) => (
          <WorkspaceMemberRow
            key={member.userId}
            workspaceId={workspaceId}
            member={member}
            teams={teams}
            self={!session || member.userId === session.user.id}
            open={opened === member.userId}
            onToggle={() => setOpened(opened === member.userId ? null : member.userId)}
          />
        ))}
      </ul>
    );
  }

  return (
    <SectionPageView
      title={t('members.title')}
      description={t('members.description')}
      wide
      toolbar={
        <PageToolbar
          search={{ value: search, onChange: onSearchChange, placeholder: t('managers.search') }}
        />
      }
    >
      <div className="space-y-4">
        {content}
        {total > 0 && <ListPager paging={paging} total={total} />}
      </div>
    </SectionPageView>
  );
}
