import type { Project } from '@/lib/api/endpoints/projects';

// The team, and in a project the project too, that a dialog belongs to.
export interface DialogPlace {
  team: { name: string; image: string | null };
  project?: string;
}

export const projectPlace = (
  project: Pick<Project, 'name' | 'teamName' | 'teamImage'>,
): DialogPlace => ({
  team: { name: project.teamName, image: project.teamImage },
  project: project.name,
});
