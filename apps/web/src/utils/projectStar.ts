import type { Project } from '@/lib/api/endpoints/projects';

// A hidden project is out of the user's navigation, so it has no star.
export function canStarProject(project: Project): boolean {
  return !project.isHidden;
}
