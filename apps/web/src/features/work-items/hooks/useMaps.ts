import { useMemo } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { buildMaps, type Maps } from '@/utils/project';

// Built again when the project's columns, labels, types, fields or people change, not when an issue
// does: every card and row takes the maps, and new ones render them all.
export function useMaps(project: ProjectDetail): Maps {
  const { issueTypes, labels, assignees, columns, customFields, merged } = project;
  return useMemo(
    () => buildMaps({ issueTypes, labels, assignees, columns, customFields, merged }),
    [issueTypes, labels, assignees, columns, customFields, merged],
  );
}
