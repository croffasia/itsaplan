import type { ReactNode } from 'react';
import type { CycleCount, CycleReport } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterValue } from '@/utils/filters';
import Avatar from '@/components/common/Avatar';
import { colorDot } from '@/components/common/fields/colorDot';
import useCyclePerson from './useCyclePerson';

// One person or label of a cycle's breakdown, and the Issues tab filter that shows its
// issues: `value` null is the issues nobody is assigned to.
export interface CycleBreakdownItem {
  key: string;
  field: 'assignee' | 'labels';
  value: FilterValue;
  name: string;
  icon: ReactNode;
  total: CycleCount;
  completed: CycleCount;
}

// The cycle's scope split by assignee and by label, in the report's order: the most
// issues first and the issues nobody is assigned to last.
export function useCycleBreakdownRows(
  project: ProjectDetail,
  report: CycleReport,
): { people: CycleBreakdownItem[]; labels: CycleBreakdownItem[] } {
  const person = useCyclePerson(project);
  const assignees = new Map(project.assignees.map((a) => [a.userId, a]));
  const labelsById = new Map(project.labels.map((l) => [l.id, l]));

  const people: CycleBreakdownItem[] = report.people.map(({ userId, total, completed }) => {
    const member = userId ? assignees.get(userId) : undefined;
    const name = person(userId);
    return {
      key: userId ?? '',
      field: 'assignee',
      value: userId,
      name,
      icon: userId ? (
        <Avatar name={name} image={member?.image} />
      ) : (
        <span className="size-5 shrink-0 rounded-full border border-dashed border-muted-foreground" />
      ),
      total,
      completed,
    };
  });
  const labels: CycleBreakdownItem[] = report.labels.map(({ labelId, total, completed }) => {
    const label = labelsById.get(labelId);
    return {
      key: String(labelId),
      field: 'labels',
      value: labelId,
      name: label?.name ?? '',
      icon: colorDot(label?.color ?? 'var(--muted-foreground)'),
      total,
      completed,
    };
  });
  return { people, labels };
}
