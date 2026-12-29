import { hasRollingDueFilter, type FilterSet } from '@/utils/filters';
import { useDisplayDay } from './useDisplayDay';

// Only views with rolling due dates need a new result when the account's day changes.
export function useFilterDay(filters: FilterSet | null | undefined) {
  return useDisplayDay(hasRollingDueFilter(filters));
}
