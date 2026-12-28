import type { Project } from '@/lib/api/endpoints/projects';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import SidebarProjectTreeRow from '@/components/layout/SidebarProjectTreeRow';

// A labelled list of projects at the top of the Projects panel, such as the starred ones. It folds
// under its label, starts as `defaultOpen` says, and the browser remembers a change under
// `storageKey`. Nothing when it is empty.
export default function SidebarProjectGroup({
  label,
  storageKey,
  defaultOpen = true,
  projects,
  currentKey,
  keyChars,
}: {
  label: string;
  storageKey: string;
  defaultOpen?: boolean;
  projects: Project[];
  currentKey: string | null;
  keyChars: number;
}) {
  const { open, toggle } = usePersistedOpen(storageKey, defaultOpen);
  if (projects.length === 0) return null;
  return (
    <SidebarFoldingGroup label={label} open={open} onOpenChange={toggle} className="py-0">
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
