import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useTeamsQuery } from '@/services/teams.service';
import TeamCreateButton from '@/components/common/TeamCreateButton';
import NewTeamModal from '@/components/layout/NewTeamModal';
import SidebarNewProjectDialog from '@/components/layout/SidebarNewProjectDialog';

// The plus in the head of the project list: a new project in a team of the workspace whose owners
// and managers include the user, or a new team for whoever may create one. Hidden while the
// workspace has no team the user can see, since the panel then offers the first team itself.
export default function SidebarNewProject() {
  const t = useTranslations('nav');
  const workspace = useCurrentWorkspace();
  const visible = (useTeamsQuery().data ?? []).filter((team) => team.workspaceId === workspace?.id);
  const teams = visible
    .filter((team) => team.role !== 'member')
    .sort((a, b) => a.name.localeCompare(b.name));
  const [teamId, setTeamId] = useState<number | null>(null);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const canCreateTeam = !!workspace?.canCreateTeam;
  if (visible.length === 0 || (teams.length === 0 && !canCreateTeam)) return null;

  return (
    <>
      <TeamCreateButton
        teams={teams}
        label={teams.length > 0 ? t('projectPicker.createProject') : t('newTeam')}
        hint={teams.length > 0 ? t('projectHint') : t('teamHint')}
        heading={t('newProjectIn')}
        onCreate={setTeamId}
        onCreateTeam={canCreateTeam ? () => setCreatingTeam(true) : undefined}
        variant="sidebar"
      />
      {teamId != null && (
        <SidebarNewProjectDialog teamId={teamId} onClose={() => setTeamId(null)} />
      )}
      {creatingTeam && workspace && (
        <NewTeamModal workspaceId={workspace.id} onClose={() => setCreatingTeam(false)} />
      )}
    </>
  );
}
