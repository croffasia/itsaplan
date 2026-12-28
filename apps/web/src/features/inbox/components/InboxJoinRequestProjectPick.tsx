import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import PickField from '@/components/common/fields/PickField';
import ProjectPick from '@/components/common/fields/ProjectPick';
import ProjectMark from '@/components/common/ProjectMark';

// The project a person who asked to join is added to, out of the workspace's projects.
export default function InboxJoinRequestProjectPick({
  value,
  projects,
  disabled,
  onChange,
}: {
  value: Project;
  projects: Project[];
  disabled: boolean;
  onChange: (project: Project) => void;
}) {
  const t = useTranslations('inbox.joinRequest');
  return (
    <ProjectPick
      value={value}
      projects={projects}
      onChange={onChange}
      trigger={
        <PickField size="sm" aria-label={t('project')} disabled={disabled} className="w-full">
          <ProjectMark projectKey={value.key} />
          <span dir="auto" className="truncate">
            {value.name} <span className="text-muted-foreground">· {value.teamName}</span>
          </span>
        </PickField>
      }
    />
  );
}
