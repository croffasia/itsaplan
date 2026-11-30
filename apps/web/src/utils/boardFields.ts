import type { LucideIcon } from 'lucide-react';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterValue } from '@/utils/filters';

// A field a scope of All projects adds to its board (see AllProjectsScopeKind): its issues
// filter and group by it as by a built-in field. The key is `x:<name>`; the filter menu
// names it by `filters.fields.<name>`, the grouping menu by `display.groupFields.<name>`.
export type BoardFieldKey = `x:${string}`;

export interface BoardField {
  key: BoardFieldKey;
  Icon: LucideIcon;
  // The values the board's issues can hold, in display order: the choices of the filter
  // and the groups of a grouping.
  values: (project: ProjectDetail) => { value: number | string; name: string }[];
  // The value one issue holds, null for none.
  valueOf: (issue: Issue, project: ProjectDetail) => FilterValue;
}

export const isBoardFieldKey = (key: string): key is BoardFieldKey => key.startsWith('x:');

export const boardFieldName = (key: BoardFieldKey) => key.slice(2);

export const boardFieldOf = (project: ProjectDetail, key: string): BoardField | undefined =>
  project.merged?.fields.find((field) => field.key === key);
