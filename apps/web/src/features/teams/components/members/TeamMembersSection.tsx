'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { InviteRow } from '@/lib/api/endpoints/invites';
import type { MemberKind } from '@/lib/api/endpoints/members';
import type { TeamMember } from '@/lib/api/endpoints/teams';
import {
  useDeleteTeamInvite,
  useRenewTeamInvite,
  useSendTeamInviteEmail,
  useRemoveTeamMember,
  useTeam,
  useTeamInvitesQuery,
  useTeamMembersQuery,
  useTeamQuery,
} from '@/services/teams.service';
import { useRouter } from 'next/navigation';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { useSession } from '@/lib/auth-client';
import { teamSectionPath } from '@/utils/paths';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import ListPager from '@/components/common/ListPager';
import { usePaging } from '@/hooks/usePaging';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import MembersEmptyState from '@/components/common/page/MembersEmptyState';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AgentSectionProvider } from '../../context/agentSection';
import TeamAgentsEmpty from '../ai-agents/TeamAgentsEmpty';
import { TeamAiAgentSheet } from '../ai-agents/TeamAiAgentSheet';
import TeamInviteDialog from './TeamInviteDialog';
import TeamInvitesList from './TeamInvitesList';
import { mayRenewInvite } from '@/utils/invites';
import { emphasis } from '@/utils/emphasis';
import TeamMemberPanel from './TeamMemberPanel';
import TeamMemberRow from './TeamMemberRow';

// The team's members, a page at a time, with the invites that have not been answered
// yet listed apart above them. People and agents work on one board, so both are listed
// and the tabs tell them apart; selecting an agent opens the section that configures it.
// Owners and managers run the list, so only they invite, see the pending invites and open a
// person's projects; only an owner removes a person from it.
export default function TeamMembersSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const tMembers = useTranslations('members');
  const tInvite = useTranslations('teams.invite');
  const tCommon = useTranslations('common');
  const team = useTeam(teamId);
  const [kind, setKind] = useState<MemberKind>('all');
  const { search, setSearch, term } = useSearchTerm();
  const paging = usePaging();
  const membersQuery = useTeamMembersQuery(teamId, { search: term, kind, ...paging.params });
  const runsTeam = team != null && team.role !== 'member';
  const invitesQuery = useTeamInvitesQuery(teamId, runsTeam);
  const deleteInvite = useDeleteTeamInvite(teamId);
  const renewInvite = useRenewTeamInvite(teamId);
  const sendInviteEmail = useSendTeamInviteEmail(teamId);
  const removeMember = useRemoveTeamMember(teamId, team?.workspaceId);
  const agentPermissions = useTeamQuery(teamId).data?.permissions.ai_agents;
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [target, setTarget] = useState<InviteRow | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [opened, setOpened] = useState<TeamMember | null>(null);
  const router = useRouter();
  const { data: session } = useSession();

  const members = membersQuery.data?.items ?? [];
  const total = membersQuery.data?.total ?? 0;
  // The invites are not part of the paged member list, so tabs and pages leave them be;
  // a search narrows them by address like it narrows the members.
  const needle = term?.toLowerCase();
  const pending = (invitesQuery.data ?? []).filter(
    (invite) => invite.status === 'pending' && (!needle || invite.email.includes(needle)),
  );

  function onKindChange(next: string) {
    setKind(next as MemberKind);
    paging.reset();
  }

  function onSearchChange(next: string) {
    setSearch(next);
    paging.reset();
  }

  function openMember(member: TeamMember) {
    if (member.agentId == null) return setOpened(member);
    router.push(
      teamSectionPath(team?.workspaceSlug ?? '', team?.ref ?? String(teamId), 'ai-agents'),
    );
  }

  // The placeholder names what the open tab holds, so the search says what it covers.
  const searchPlaceholder = {
    all: tMembers('search.all'),
    human: tMembers('search.people'),
    agent: tMembers('search.agents'),
  }[kind];

  let content: ReactNode;
  if (membersQuery.isPending) {
    content = <ListSkeleton rows={4} rowClassName="h-12" />;
  } else if (membersQuery.isLoadingError) {
    content = <LoadFailed onRetry={() => void membersQuery.refetch()} />;
  } else if (members.length === 0) {
    content = (
      <MembersEmptyState
        kind={kind}
        searching={term !== undefined}
        noAgents={
          agentPermissions && (
            <TeamAgentsEmpty
              canCreate={agentPermissions.create}
              onCreate={() => setCreatingAgent(true)}
            />
          )
        }
      />
    );
  } else {
    content = (
      <div className="overflow-x-auto">
        <Table className="min-w-[720px] table-fixed">
          <colgroup>
            <col className="w-[46%]" />
            <col className="w-[16%]" />
            <col className="w-[20%]" />
            <col className="w-[18%]" />
          </colgroup>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-xs font-medium text-muted-foreground">
                {t('columns.account')}
              </TableHead>
              <TableHead className="text-xs font-medium text-muted-foreground">
                {t('columns.role')}
              </TableHead>
              <TableHead className="text-xs font-medium text-muted-foreground">
                {t('columns.joined')}
              </TableHead>
              <TableHead className="text-end text-xs font-medium text-muted-foreground">
                {tCommon('actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => (
              <TeamMemberRow
                key={member.userId}
                member={member}
                teamId={teamId}
                viewerRole={team?.role ?? 'member'}
                self={member.userId === session?.user.id}
                onRemove={member.agentId == null ? setRemoving : undefined}
                onOpen={runsTeam || member.agentId != null ? () => openMember(member) : undefined}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <SectionPageView
      title={t('sections.members.title')}
      description={t('sections.members.description')}
      docs="teams#invite-people"
      wide
      toolbar={
        <PageToolbar
          search={{ value: search, onChange: onSearchChange, placeholder: searchPlaceholder }}
          create={
            runsTeam && (
              <PageCreateButton label={tInvite('action')} onClick={() => setInviting(true)} />
            )
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        {pending.length > 0 && (
          <TeamInvitesList
            invites={pending}
            onRevoke={setTarget}
            onRenew={(expired) => renewInvite.mutate(expired.id)}
            canRenew={(invite) =>
              mayRenewInvite(invite, { teamRole: team?.role ?? null, ownsProject: false })
            }
            renewingId={renewInvite.isPending ? (renewInvite.variables ?? null) : null}
            onResend={(valid) => sendInviteEmail.mutate(valid.id)}
            resendingId={sendInviteEmail.isPending ? (sendInviteEmail.variables ?? null) : null}
          />
        )}

        <Tabs value={kind} onValueChange={onKindChange}>
          <TabsList variant="line" className="w-auto border-b-0">
            <TabsTrigger value="all">{tMembers('tabs.all')}</TabsTrigger>
            <TabsTrigger value="human">{tMembers('tabs.people')}</TabsTrigger>
            <TabsTrigger value="agent">{tMembers('tabs.agents')}</TabsTrigger>
          </TabsList>
        </Tabs>

        {content}

        {total > 0 && <ListPager paging={paging} total={total} />}
      </div>

      {agentPermissions && (
        <AgentSectionProvider teamId={teamId} permissions={agentPermissions}>
          <TeamAiAgentSheet
            open={creatingAgent}
            agent={null}
            onClose={() => setCreatingAgent(false)}
          />
        </AgentSectionProvider>
      )}

      {inviting && team && (
        <TeamInviteDialog teamId={teamId} teamRole={team.role} onClose={() => setInviting(false)} />
      )}

      {opened && (
        <TeamMemberPanel
          teamId={teamId}
          member={members.find(({ userId }) => userId === opened.userId) ?? opened}
          viewerRole={team?.role ?? 'member'}
          self={opened.userId === session?.user.id}
          onClose={() => setOpened(null)}
        />
      )}

      {removing && (
        <ConfirmDialog
          title={t('members.removeConfirm')}
          confirmLabel={t('members.removeConfirm')}
          onConfirm={async () => {
            await removeMember.mutateAsync(removing.userId);
            setRemoving(null);
            toast.success(t('members.removed', { name: removing.name || removing.email }));
          }}
          onClose={() => setRemoving(null)}
        >
          <div className="text-sm text-muted-foreground">
            {t.rich('members.removeDescription', {
              name: removing.name || removing.email,
              ...emphasis,
            })}
          </div>
        </ConfirmDialog>
      )}

      {target && (
        <ConfirmDialog
          title={tInvite('revokeConfirm')}
          confirmLabel={tInvite('revokeConfirm')}
          onConfirm={async () => {
            await deleteInvite.mutateAsync(target.id);
            setTarget(null);
          }}
          onClose={() => setTarget(null)}
        >
          <div className="text-sm text-muted-foreground">
            {tInvite.rich('revokeDescription', { email: target.email, ...emphasis })}
          </div>
        </ConfirmDialog>
      )}
    </SectionPageView>
  );
}
