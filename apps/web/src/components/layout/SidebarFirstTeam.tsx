import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { Button } from '@/components/ui/button';
import NewTeamModal from '@/components/layout/NewTeamModal';
import SidebarFirstTeamArt from '@/components/layout/SidebarFirstTeamArt';
import SidebarHero from '@/components/layout/SidebarHero';

const PLACE = 'my-auto px-4 py-6';

// The Projects panel while it has no team to list: it creates the first one, or, for a user who
// may not, says who adds people to teams.
export default function SidebarFirstTeam() {
  const t = useTranslations('nav');
  const tShell = useTranslations('shell');
  const workspace = useCurrentWorkspace();
  const [creating, setCreating] = useState(false);
  if (!workspace) return null;
  if (!workspace.canCreateTeam)
    return (
      <SidebarHero
        className={PLACE}
        art={<SidebarFirstTeamArt />}
        title={t('firstTeam.memberTitle')}
        text={tShell('noTeamsMemberHint')}
      />
    );

  return (
    <>
      <SidebarHero
        className={PLACE}
        art={<SidebarFirstTeamArt />}
        title={t('firstTeam.title')}
        text={t('teamHint')}
        action={
          <Button size="sm" className="w-full" onClick={() => setCreating(true)}>
            <Plus />
            {tShell('createTeam')}
          </Button>
        }
      />
      {creating && <NewTeamModal workspaceId={workspace.id} onClose={() => setCreating(false)} />}
    </>
  );
}
