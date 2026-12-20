import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { SettingsIcon } from '@animateicons/react/lucide/settings-icon';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { teamPath } from '@/utils/paths';
import NewTeamModal from '@/components/layout/NewTeamModal';
import ToolbarIconButton from '@/components/layout/ToolbarIconButton';
import { useManageTeamsHref } from './hooks/useManageTeamsHref';

// The actions on the Teams heading of the project list: a new team for whoever may create one in
// the workspace, and Manage teams. The new team opens, where its first project is made.
export default function SidebarTeamsActions({ project }: { project?: Project }) {
  const t = useTranslations('nav');
  const router = useRouter();
  const workspace = useCurrentWorkspace();
  const manageHref = useManageTeamsHref(project);
  const [creating, setCreating] = useState(false);

  return (
    <div className="absolute end-2 top-2 flex h-8 items-center gap-0.5">
      {workspace?.canCreateTeam && (
        <ToolbarIconButton
          icon={PlusIcon}
          aria-label={t('newTeam')}
          title={t('newTeam')}
          onClick={() => setCreating(true)}
        />
      )}
      <ToolbarIconButton
        icon={SettingsIcon}
        aria-label={t('manageTeams')}
        title={t('manageTeams')}
        onClick={() => router.push(manageHref)}
      />
      {creating && workspace && (
        <NewTeamModal
          workspaceId={workspace.id}
          onClose={() => setCreating(false)}
          onCreated={(team) => router.push(teamPath(team.workspaceSlug, team.ref))}
        />
      )}
    </div>
  );
}
