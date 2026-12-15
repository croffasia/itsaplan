import { useState } from 'react';
import type { Project } from '@/lib/api/endpoints/projects';
import TeamMark from '@/components/common/TeamMark';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import SidebarProjectTreeRow from '@/components/layout/SidebarProjectTreeRow';

// A team in the Projects panel. Each time the panel opens, every team starts folded. Folded teams
// sit close together; an open one takes room below its projects only, so its own row stays in
// place. A search keeps it open.
export default function SidebarProjectTreeTeam({
  name,
  image,
  projects,
  currentKey,
  forceOpen,
  keyChars,
}: {
  name: string;
  image: string | null;
  projects: Project[];
  currentKey: string | null;
  forceOpen: boolean;
  keyChars: number;
}) {
  const [open, setOpen] = useState(false);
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
