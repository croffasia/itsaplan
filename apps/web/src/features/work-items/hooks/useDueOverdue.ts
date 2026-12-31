import { useSyncExternalStore } from 'react';
import type { StateType } from '@/lib/api/endpoints/columns';
import { isDueOverdue, onDisplayTimezoneChange } from '@/utils/dates';

// The account time zone loads after the first paint, and cards and rows are memoized, so
// the mark follows the zone itself.
export function useDueOverdue(value: string | null, stateType?: StateType): boolean {
  return useSyncExternalStore(
    onDisplayTimezoneChange,
    () => isDueOverdue(value, stateType),
    () => false,
  );
}
