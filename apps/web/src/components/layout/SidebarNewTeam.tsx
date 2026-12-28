import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import PlusButton from '@/components/common/PlusButton';
import NewTeamModal from '@/components/layout/NewTeamModal';

// The plus on the Teams heading of the project list, for whoever may create a team.
export default function SidebarNewTeam() {
  const t = useTranslations('nav');
  const workspace = useCurrentWorkspace();
  const [creating, setCreating] = useState(false);
  if (!workspace?.canCreateTeam) return null;

  return (
    <>
      <PlusButton
        label={t('newTeam')}
        hint={t('teamHint')}
        className="absolute end-2.5 top-2.5"
        onClick={() => setCreating(true)}
      />
      {creating && <NewTeamModal workspaceId={workspace.id} onClose={() => setCreating(false)} />}
    </>
  );
}
