import type { ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import TeamMark from '@/components/common/TeamMark';
import PopoverPick from './PopoverPick';

// One of `projects`, picked from their teams, which open and close, or by a search on the
// project's name, key and team. The host draws the `trigger`, and leaves `value` out where picking
// one opens it.
export default function ProjectPick({
  value,
  projects,
  onChange,
  contentClassName = 'w-80',
  ...pick
}: {
  value?: Project;
  projects: Project[];
  onChange: (project: Project) => void;
} & Pick<
  ComponentProps<typeof PopoverPick>,
  'trigger' | 'contentClassName' | 'open' | 'onOpenChange' | 'align' | 'onCloseAutoFocus'
>) {
  const t = useTranslations('common');
  const teams = new Map<number, Project[]>();
  for (const project of projects) {
    teams.set(project.teamId, [...(teams.get(project.teamId) ?? []), project]);
  }

  return (
    <PopoverPick
      {...pick}
      collapsible
      inputPlaceholder={t('findProject')}
      emptyText={t('nothingFound')}
      contentClassName={contentClassName}
      groups={[...teams.values()].map((team) => ({
        heading: team[0].teamName,
        icon: <TeamMark name={team[0].teamName} image={team[0].teamImage} small />,
        items: team.map((project) => ({
          key: String(project.id),
          search: `${project.name} ${project.key} ${project.teamName}`,
          icon: null,
          label: project.name,
          selected: project.id === value?.id,
          onSelect: () => onChange(project),
        })),
      }))}
    />
  );
}
