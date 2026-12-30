'use client';

import { useState } from 'react';
import { Archive, ArchiveRestore, Copy, LayoutTemplate, LogOut, Pencil, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { AccessVia } from '@/lib/api/endpoints/projects';
import type { TeamProject, TeamRole } from '@/lib/api/endpoints/teams';
import { useSession } from '@/lib/auth-client';
import { useSetTeamProjectArchived } from '@/services/projects.service';
import { useTeam } from '@/services/teams.service';
import RowAction from '@/components/common/RowAction';
import NewProjectModal from '@/components/layout/NewProjectModal';
import { useManagesWorkspace } from '../../hooks/useManagesWorkspace';
import TeamProjectDeleteDialog from './TeamProjectDeleteDialog';
import TeamProjectEditModal from './TeamProjectEditModal';
import TeamProjectLeaveDialog from './TeamProjectLeaveDialog';
import WorkspaceTemplateSaveModal from '../WorkspaceTemplateSaveModal';

// What the reader may do with one project of the team, as the actions of the panel
// header. Editing, copying and archiving follow their rank in the team — a manager does
// all three, an owner also deletes — and saving as a template their role in the
// workspace, whose owner and admins keep its templates. Leaving follows their membership
// in the project, which its last owner, and anyone a provisioned group put there, cannot
// give up. The API refuses every change to an archived project but restoring, copying,
// deleting and saving it as a template, so editing and leaving are not offered.
export default function TeamProjectActions({
  teamId,
  teamRole,
  project,
  viewer,
}: {
  teamId: number;
  teamRole: TeamRole;
  project: TeamProject;
  viewer: { via: AccessVia; source: 'invite' | 'scim' } | null;
}) {
  const t = useTranslations('projects');
  const { data: session } = useSession();
  const [editing, setEditing] = useState(false);
  const [copying, setCopying] = useState(false);
  const [templating, setTemplating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const setArchived = useSetTeamProjectArchived();
  const workspaceId = useTeam(teamId)?.workspaceId;
  const managesWorkspace = useManagesWorkspace(workspaceId);

  const userId = session?.user.id;
  const isLastOwner = project.owners.length === 1 && project.owners[0].userId === userId;
  // A provisioned membership ends at the identity provider, so it is not given up here.
  const archived = project.archivedAt != null;
  const canLeave =
    !archived && viewer?.via === 'member' && !isLastOwner && viewer.source !== 'scim';
  const canEdit = teamRole !== 'member';
  const canDelete = teamRole === 'owner';

  function toggleArchived() {
    setArchived.mutate(
      { teamId, projectId: project.id, archived: !archived },
      {
        onSuccess: () =>
          toast.success(t(archived ? 'restored' : 'archived', { name: project.name })),
      },
    );
  }

  return (
    <div className="flex items-center gap-1">
      {canEdit && (
        <>
          {!archived && (
            <RowAction icon={Pencil} label={t('editAction')} onClick={() => setEditing(true)} />
          )}
          <RowAction icon={Copy} label={t('copyAction')} onClick={() => setCopying(true)} />
          <RowAction
            icon={archived ? ArchiveRestore : Archive}
            label={t(archived ? 'restoreAction' : 'archiveAction')}
            onClick={toggleArchived}
          />
        </>
      )}
      {managesWorkspace && (
        <RowAction
          icon={LayoutTemplate}
          label={t('saveTemplateAction')}
          onClick={() => setTemplating(true)}
        />
      )}
      {canLeave && (
        <RowAction icon={LogOut} label={t('leaveAction')} onClick={() => setLeaving(true)} />
      )}
      {canDelete && (
        <RowAction
          icon={Trash}
          label={t('deleteAction')}
          destructive
          onClick={() => setDeleting(true)}
        />
      )}

      {editing && (
        <TeamProjectEditModal teamId={teamId} project={project} onClose={() => setEditing(false)} />
      )}

      {copying && (
        <NewProjectModal teamId={teamId} copyFrom={project} onClose={() => setCopying(false)} />
      )}

      {templating && workspaceId !== undefined && (
        <WorkspaceTemplateSaveModal
          workspaceId={workspaceId}
          project={project}
          onClose={() => setTemplating(false)}
        />
      )}

      {deleting && (
        <TeamProjectDeleteDialog
          teamId={teamId}
          project={project}
          onClose={() => setDeleting(false)}
        />
      )}

      {leaving && userId && (
        <TeamProjectLeaveDialog
          project={project}
          userId={userId}
          onClose={() => setLeaving(false)}
        />
      )}
    </div>
  );
}
