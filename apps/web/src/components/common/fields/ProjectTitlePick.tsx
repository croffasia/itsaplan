import type { Project } from '@/lib/api/endpoints/projects';
import DialogPlaceButton, { PLACE_LIST_CLASS } from '@/components/common/overlay/DialogPlaceButton';
import DialogPlaceName from '@/components/common/overlay/DialogPlaceName';
import { projectPlace } from '@/utils/dialogPlace';
import ProjectPick from './ProjectPick';

// The project something new is created in, in the dialog's header where a project's dialog names
// its place: a menu of `projects` by team, or only the name when there is one. `label` names what
// is picked to a screen reader.
export default function ProjectTitlePick({
  value,
  projects,
  label,
  onChange,
}: {
  value: Project;
  projects: Project[];
  label: string;
  onChange: (project: Project) => void;
}) {
  const name = <DialogPlaceName {...projectPlace(value)} />;
  if (projects.length < 2) return name;

  return (
    <ProjectPick
      value={value}
      projects={projects}
      onChange={onChange}
      contentClassName={PLACE_LIST_CLASS}
      trigger={<DialogPlaceButton label={label}>{name}</DialogPlaceButton>}
    />
  );
}
