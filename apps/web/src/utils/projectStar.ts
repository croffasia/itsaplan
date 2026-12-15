import type { Project } from '@/lib/api/endpoints/projects';

// A member stars a project. One reached through the workspace or the team only is not theirs to
// star, and a hidden one is out of their navigation.
export function canStarProject(project: Project): boolean {
  return project.via !== 'workspace' && project.via !== 'team' && !project.isHidden;
}
