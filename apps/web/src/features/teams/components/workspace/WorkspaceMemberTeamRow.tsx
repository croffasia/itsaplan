'use client';

import { useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceMember } from '@/lib/api/endpoints/workspaces';
import { useRemoveTeamMember } from '@/services/teams.service';
import { emphasis } from '@/utils/emphasis';
import MemberProvisionedBadge from '@/components/common/MemberProvisionedBadge';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import RowAction from '@/components/common/RowAction';
import TeamMark from '@/components/common/TeamMark';
import { Button } from '@/components/ui/button';
import TeamMemberPanel from '../members/TeamMemberPanel';
import WorkspaceMemberTeamPicker from './WorkspaceMemberTeamPicker';

export default function WorkspaceMemberTeamRow({
  team,
  member,
  membership,
  destinations,
  self,
}: {
  team: Team;
  member: WorkspaceMember;
  membership: WorkspaceMember['teams'][number];
  destinations: Team[];
  self: boolean;
}) {
  const t = useTranslations('teams');
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const remove = useRemoveTeamMember(team.id, team.workspaceId);
  const name = member.name || member.email;
  const provisioned = membership.source === 'scim' && membership.role === 'member';
  const lastOwner = membership.role === 'owner' && team.ownerCount <= 1;
  const canRemove =
    team.role === 'owner' && !self && !provisioned && !membership.scimProtected && !lastOwner;
  const canEdit = team.role === 'owner' || team.role === 'manager';

  return (
    <DialogPlaceProvider value={{ team }}>
      <li>
        <div className="flex flex-wrap items-center gap-2 py-2">
          <div className="flex min-w-0 flex-1 basis-44 items-center gap-2">
            <TeamMark name={team.name} image={team.image} className="size-7 rounded-lg" />
            <span className="min-w-0">
              <span dir="auto" className="block truncate text-sm font-medium">
                {team.name}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t(`manage.roles.${membership.role}`)}
              </span>
            </span>
            {provisioned && <MemberProvisionedBadge />}
          </div>
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              {t('memberProjects.title')}
              <ArrowUpRight />
            </Button>
          )}
          {canRemove && destinations.length > 0 && (
            <WorkspaceMemberTeamPicker
              workspaceId={team.workspaceId}
              member={member}
              teams={destinations}
              source={team}
            />
          )}
          {canRemove && (
            <RowAction
              label={t('members.removeAction')}
              icon={X}
              destructive
              onClick={() => setRemoving(true)}
            />
          )}
        </div>
        {editing && canEdit && (
          <TeamMemberPanel
            teamId={team.id}
            teamName={team.name}
            member={{ ...member, ...membership, agentId: null, username: null }}
            viewerRole={team.role}
            self={self}
            isLastOwner={lastOwner}
            onClose={() => setEditing(false)}
          />
        )}
        {removing && canRemove && (
          <ConfirmDialog
            title={t('members.removeConfirm')}
            confirmLabel={t('members.removeConfirm')}
            onConfirm={async () => {
              await remove.mutateAsync(member.userId);
              setRemoving(false);
              toast.success(t('members.removed', { name }));
            }}
            onClose={() => setRemoving(false)}
          >
            <div className="text-sm text-muted-foreground">
              {t.rich('members.removeDescription', { name, ...emphasis })}
            </div>
          </ConfirmDialog>
        )}
      </li>
    </DialogPlaceProvider>
  );
}
