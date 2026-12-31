import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterCondition, FilterSet } from '@/utils/filters';
import { columnKey, nameKey } from '@/utils/mergedProjects';

// A condition over several projects holds the id of one project's column, type or label,
// which stands for every one of its name (see sameName). Whoever does not see that project
// cannot tell the name by the id, so a shared filter is stored with the names beside the ids
// and each person reads it with the ids they see.

type NamedValues = Map<number, string>;

function namedValues(project: ProjectDetail, field: string): NamedValues | null {
  switch (field) {
    case 'status':
      return new Map(project.columns.map((c) => [c.id, columnKey(c)]));
    case 'type':
      return new Map(project.issueTypes.map((t) => [t.id, nameKey(t)]));
    case 'initiativeLabels':
    case 'labels':
      return new Map(project.labels.map((l) => [l.id, nameKey(l)]));
    default:
      return null;
  }
}

function mapNamed(
  filters: FilterSet,
  project: ProjectDetail | null,
  change: (cond: FilterCondition, named: NamedValues) => FilterCondition,
): FilterSet {
  if (!project?.merged) return filters;
  return {
    ...filters,
    conditions: filters.conditions.map((cond) => {
      // The server stores the set without inspecting it, so a condition may come with no list.
      const named = Array.isArray(cond.values) ? namedValues(project, cond.field) : null;
      return named ? change(cond, named) : cond;
    }),
  };
}

// The set as it is stored.
export function withValueNames(filters: FilterSet, project: ProjectDetail | null): FilterSet {
  return mapNamed(filters, project, (cond, named) => {
    const names: Record<number, string> = {};
    for (const value of cond.values) {
      if (typeof value !== 'number') continue;
      const name = named.get(value) ?? cond.names?.[value];
      if (name !== undefined) names[value] = name;
    }
    return { ...cond, names };
  });
}

// The stored set as the person reads it: each value is the id that stands for its name among
// their projects. A name none of them has leaves the stored id, which matches nothing.
export function withLocalValues(filters: FilterSet, project: ProjectDetail | null): FilterSet {
  return mapNamed(filters, project, (cond, named) => {
    const firstOf = new Map<string, number>();
    for (const [id, name] of named) firstOf.set(name, Math.min(id, firstOf.get(name) ?? id));
    const local = cond.values.map((value) => {
      if (typeof value !== 'number') return value;
      const name = named.get(value) ?? cond.names?.[value];
      return name === undefined ? value : (firstOf.get(name) ?? value);
    });
    return { ...cond, values: [...new Set(local)] };
  });
}
