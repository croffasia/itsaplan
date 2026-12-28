import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import TeamMark from '@/components/common/TeamMark';
import SidebarFirstProject from '@/components/layout/SidebarFirstProject';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import SidebarProjectTreeRow from '@/components/layout/SidebarProjectTreeRow';

// A team in the Projects panel. Each time the panel opens, a team starts folded, unless
// `defaultOpen`. Folded teams sit close together; an open one takes room below its projects only,
// so its own row stays in place. A search keeps it open, with its matches alone. With no project
// to list it offers the first one, unless it `hasProjects` the user hid. `team` is missing when the
// user sees a project of a team they are not in.
export default function SidebarProjectTreeTeam({
  name,
  image,
  team,
  projects,
  hasProjects,
  currentKey,
  defaultOpen,
  forceOpen,
  keyChars,
}: {
  name: string;
  image: string | null;
  team: Team | undefined;
  projects: Project[];
  hasProjects: boolean;
  currentKey: string | null;
  defaultOpen: boolean;
  forceOpen: boolean;
  keyChars: number;
}) {
  const t = useTranslations('nav.projectPicker');
  const [open, setOpen] = useState(defaultOpen);
  return (
    <SidebarFoldingGroup
      label={
        <>
          <TeamMark name={name} image={image} small />
          <span dir="auto" className="truncate">
            {name}
          </span>
        </>
      }
      open={forceOpen || open}
      onOpenChange={setOpen}
      className="py-0 group-data-[state=open]/collapsible:pb-2"
      labelClassName="gap-2 text-sm font-normal text-sidebar-foreground"
    >
      {team && projects.length === 0 && (
        <li>
          {hasProjects ? (
            <p className="ps-8 pe-2 pt-1 pb-2 text-xs text-muted-foreground">
              {t('allHiddenTitle')}
            </p>
          ) : (
            <SidebarFirstProject team={team} />
          )}
        </li>
      )}
      {projects.map((project) => (
        <SidebarProjectTreeRow
          key={project.id}
          project={project}
          current={project.ref === currentKey}
          keyChars={keyChars}
        />
      ))}
    </SidebarFoldingGroup>
  );
}
