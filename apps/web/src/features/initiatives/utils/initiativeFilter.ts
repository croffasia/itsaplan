import type { InitiativeFilter, InitiativeGrouping } from '@/lib/api/endpoints/initiatives';

// The filter of a list of initiatives, kept in the query string, so a reload or a shared link
// opens the list as it was.
const FILTER_PARAMS = {
  statuses: 'status',
  owners: 'owner',
  priorities: 'priority',
  healths: 'health',
  labels: 'label',
} as const;

export type FilterKey = keyof typeof FILTER_PARAMS;

const list = (value: string | null) => (value ? value.split(',').filter(Boolean) : []);

export function readInitiativeFilter(params: URLSearchParams): InitiativeFilter {
  const filter: InitiativeFilter = {};
  for (const [key, param] of Object.entries(FILTER_PARAMS) as [FilterKey, string][]) {
    const values = list(params.get(param));
    if (values.length > 0) filter[key] = values;
  }
  return filter;
}

export function withFilter(params: URLSearchParams, key: FilterKey, values: string[]) {
  const next = new URLSearchParams(params);
  if (values.length > 0) next.set(FILTER_PARAMS[key], values.join(','));
  else next.delete(FILTER_PARAMS[key]);
  return next;
}

export function withoutFilters(params: URLSearchParams) {
  const next = new URLSearchParams(params);
  for (const param of Object.values(FILTER_PARAMS)) next.delete(param);
  return next;
}

export const filtersInUse = (filter: InitiativeFilter) =>
  Object.keys(FILTER_PARAMS).some((key) => (filter[key as FilterKey]?.length ?? 0) > 0);

// How many initiatives a group lists before "Show more", and loads on each one.
export const GROUP_PAGE_SIZE = 25;

const OPEN_STATUSES = ['active', 'planned', 'proposed'];

// The read that loads more of one group: the list's filter, with the open statuses the list
// shows unless the filter names others, narrowed to the group's key.
export function groupFilter(
  filter: InitiativeFilter,
  grouping: InitiativeGrouping,
  key: string,
): InitiativeFilter {
  const listed = { ...filter, statuses: filter.statuses?.length ? filter.statuses : OPEN_STATUSES };
  switch (grouping) {
    case 'status':
      return { ...listed, statuses: [key] };
    case 'priority':
      return { ...listed, priorities: [key] };
    case 'owner':
      return { ...listed, owners: [key] };
    case 'team':
      return { ...listed, teams: [key] };
    case 'label':
      return { ...listed, labels: key.split(',') };
    case 'none':
      return listed;
  }
}
