import { useMemo } from 'react';
import type { ProjectDetail, ProjectScaffold } from '@/lib/api/endpoints/projects';

// The project without its issues, for the cells that edit one: this object stays the same
// when an issue changes, so the cells of the other rows do not render again.
export function useScaffold({
  project,
  columns,
  issueTypes,
  labels,
  labelGroups,
  assignees,
  customFields,
  issueTemplates,
  viewer,
  permissions,
  sharingEnabled,
}: ProjectDetail): ProjectScaffold {
  return useMemo(
    () => ({
      project,
      columns,
      issueTypes,
      labels,
      labelGroups,
      assignees,
      customFields,
      issueTemplates,
      viewer,
      permissions,
      sharingEnabled,
    }),
    [
      project,
      columns,
      issueTypes,
      labels,
      labelGroups,
      assignees,
      customFields,
      issueTemplates,
      viewer,
      permissions,
      sharingEnabled,
    ],
  );
}
