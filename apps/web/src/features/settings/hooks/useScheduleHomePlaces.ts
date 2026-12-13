import { useMemo } from 'react';
import type { AgentSchedule, ScheduleProject } from '@/lib/api/endpoints/agentSchedules';
import type { Project } from '@/lib/api/endpoints/projects';
import type { PermissionAction } from '@/lib/api/endpoints/roles';

// The projects of the schedules under Home, from the workspace's `projects` and the ones `listed`
// where the person reads schedules: each schedule's project and column, what the person may do
// there, and the projects a new schedule can be created in.
export function useScheduleHomePlaces(
  projects: Project[] | undefined,
  listed: ScheduleProject[] | undefined,
) {
  const places = useMemo(
    () => new Map((projects ?? []).map((project) => [project.id, project])),
    [projects],
  );
  const rights = useMemo(() => new Map((listed ?? []).map((one) => [one.id, one])), [listed]);

  const creatable = [...rights.values()].flatMap((one) =>
    one.can.create && places.has(one.id) ? [places.get(one.id)!] : [],
  );
  const projectOf = (schedule: AgentSchedule) => places.get(schedule.projectId);
  const columnName = (schedule: AgentSchedule | null) =>
    rights.get(schedule?.projectId ?? 0)?.columns.find((column) => column.id === schedule?.columnId)
      ?.name ?? null;
  // Anyone listed reads the schedules of their project.
  const can = (schedule: AgentSchedule, action: PermissionAction) =>
    action === 'read' || (rights.get(schedule.projectId)?.can[action] ?? false);
  const canEditIn = (project: Project) => rights.get(project.id)?.can.edit ?? false;

  return { creatable, projectOf, columnName, can, canEditIn };
}
