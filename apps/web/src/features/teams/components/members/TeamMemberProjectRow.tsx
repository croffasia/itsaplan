'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { MemberRoleControl } from '@/cloud';
import type { Role } from '@/lib/api/endpoints/roles';
import type { TeamMember, TeamMemberProject } from '@/lib/api/endpoints/teams';
import { useRemoveMember } from '@/services/members.service';
import { useDialogPlace } from '@/context/dialogPlace';
import ArchivedBadge from '@/components/common/ArchivedBadge';
import MemberProvisionedBadge from '@/components/common/MemberProvisionedBadge';
import ProjectMark from '@/components/common/ProjectMark';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import DialogPlaceName from '@/components/common/overlay/DialogPlaceName';
import RowAction from '@/components/common/RowAction';
import { emphasis } from '@/utils/emphasis';

// The role is only read where the API refuses a change: the reader's own, one the identity
// provider manages, and any in an archived project.
export default function TeamMemberProjectRow({
  project,
  member,
  roles,
  self,
}: {
  project: TeamMemberProject;
  member: TeamMember;
  roles: Role[];
  self: boolean;
}) {
  const t = useTranslations('teams.memberProjects');
  const removeMember = useRemoveMember(project.ref);
  const page = useDialogPlace();
  const [removing, setRemoving] = useState(false);

  const { membership } = project;
  if (!membership) return null;
  const provisioned = membership.source === 'scim';
  const canManage = !self && !provisioned && project.archivedAt === null;
  const projectMember = { ...member, ...membership, isAgent: false };
  const name = member.name || member.email;

  return (
    <li className="group -mx-2.5 flex h-11 items-center gap-3 rounded-lg px-2.5 hover:bg-muted/50">
      <ProjectMark projectKey={project.key} className="size-7 rounded-[7px] text-[11px]" />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate text-sm font-medium">{project.name}</span>
        {project.archivedAt && <ArchivedBadge />}
        {provisioned && <MemberProvisionedBadge />}
      </div>
      <div className="max-w-48 shrink-0">
        <MemberRoleControl
          projectKey={project.ref}
          member={projectMember}
          roles={roles}
          canManage={canManage}
          canGrantOwner
          isLastOwner={membership.isLastOwner}
          borderless
        />
      </div>
      {!self && (
        <div className="-ms-2 size-7 shrink-0">
          {canManage && !membership.isLastOwner && (
            <RowAction
              icon={X}
              label={t('remove')}
              destructive
              className="size-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
              onClick={() => setRemoving(true)}
            />
          )}
        </div>
      )}

      {removing && (
        <ConfirmDialog
          title={t('remove')}
          scope={page && <DialogPlaceName team={page.team} project={project.name} />}
          confirmLabel={t('remove')}
          onConfirm={async () => {
            await removeMember.mutateAsync(member.userId);
            setRemoving(false);
          }}
          onClose={() => setRemoving(false)}
        >
          <div className="text-sm text-muted-foreground">
            {t.rich('removeDescription', { name, rank: member.role, ...emphasis })}
          </div>
        </ConfirmDialog>
      )}
    </li>
  );
}
