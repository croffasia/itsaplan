import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useTeamsQuery } from '@/services/teams.service';
import TeamCreateButton from '@/components/common/TeamCreateButton';
import SidebarNewProjectDialog from '@/components/layout/SidebarNewProjectDialog';

// The plus in the head of the project list. It creates a project in a team of the workspace
// whose owners and managers include the user, picked from a menu when there are several, and
// shows nothing when there is none.
export default function SidebarNewProject() {
  const t = useTranslations('nav');
  const workspace = useCurrentWorkspace();
  const teams = (useTeamsQuery().data ?? [])
    .filter((team) => team.workspaceId === workspace?.id && team.role !== 'member')
    .sort((a, b) => a.name.localeCompare(b.name));
  const [teamId, setTeamId] = useState<number | null>(null);
  if (teams.length === 0) return null;

  return (
    <>
      <TeamCreateButton
        teams={teams}
        label={t('projectPicker.createProject')}
        heading={t('newProjectIn')}
        onCreate={setTeamId}
        compact
      />
      {teamId != null && (
        <SidebarNewProjectDialog teamId={teamId} onClose={() => setTeamId(null)} />
      )}
    </>
  );
}
