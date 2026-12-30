import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import ProjectsEmptyArt from '@/components/common/ProjectsEmptyArt';
import { Button } from '@/components/ui/button';

// What a project is, in place of the list of a team that has none. A member lists only the projects
// they are in, so they are told who adds them to one.
export default function TeamProjectsEmpty({
  canCreate,
  onCreate,
}: {
  canCreate: boolean;
  onCreate: () => void;
}) {
  const t = useTranslations('teams.panel');
  const tNav = useTranslations('nav');
  const tShell = useTranslations('shell');
  if (!canCreate)
    return (
      <EmptyState
        art={<ProjectsEmptyArt />}
        title={tNav('firstProject.memberTitle')}
        description={tShell('noProjectAccessHint')}
        docs="projects"
      />
    );

  return (
    <EmptyState
      art={<ProjectsEmptyArt />}
      title={t('noProjects')}
      description={tNav('projectHint')}
      docs="projects"
    >
      <Button size="sm" className="h-8 gap-1.5" onClick={onCreate}>
        <Plus className="size-3.5" />
        {tNav('projectPicker.createProject')}
      </Button>
    </EmptyState>
  );
}
