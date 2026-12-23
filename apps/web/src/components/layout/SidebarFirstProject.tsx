import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { Button } from '@/components/ui/button';
import ProjectsEmptyArt from '@/components/common/ProjectsEmptyArt';
import SidebarHero from '@/components/layout/SidebarHero';
import SidebarNewProjectDialog from '@/components/layout/SidebarNewProjectDialog';

const PLACE = 'px-2 pt-6 pb-4';

// The place of a team's projects in the Projects panel while it has none to list: it creates the
// first one, or tells a member who adds people to projects.
export default function SidebarFirstProject({ team }: { team: Team }) {
  const t = useTranslations('nav');
  const tShell = useTranslations('shell');
  const [creating, setCreating] = useState(false);
  if (team.role === 'member')
    return (
      <SidebarHero
        className={PLACE}
        art={<ProjectsEmptyArt />}
        title={t('firstProject.memberTitle')}
        text={tShell('noProjectAccessHint')}
      />
    );

  return (
    <>
      <SidebarHero
        className={PLACE}
        art={<ProjectsEmptyArt />}
        title={t('firstProject.title')}
        text={t('projectHint')}
        action={
          <Button size="sm" className="w-full" onClick={() => setCreating(true)}>
            <Plus />
            {t('projectPicker.createProject')}
          </Button>
        }
      />
      {creating && <SidebarNewProjectDialog teamId={team.id} onClose={() => setCreating(false)} />}
    </>
  );
}
