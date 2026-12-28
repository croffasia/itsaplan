import { useSyncExternalStore } from 'react';
import { displayDay, fromZonedParts, onDisplayTimezoneChange } from '@/utils/dates';
import { hasRollingDueFilter, type FilterSet } from '@/utils/filters';

const noDay = () => undefined;
const inactive = () => noDay;

function subscribe(onChange: () => void) {
  let timer: number;
  function schedule() {
    window.clearTimeout(timer);
    const tomorrow = new Date(displayDay() + 'T00:00:00Z');
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const midnight = fromZonedParts(tomorrow.toISOString().slice(0, 10), '00:00');
    const delay = Date.parse(midnight) - Date.now();
    // Some time zones skip midnight when the clocks advance.
    timer = window.setTimeout(refresh, delay > 0 ? delay : 60_000 - (Date.now() % 60_000));
  }
  function refresh() {
    onChange();
    schedule();
  }
  schedule();
  const unsubscribe = onDisplayTimezoneChange(refresh);
  window.addEventListener('focus', refresh);
  return () => {
    unsubscribe();
    window.clearTimeout(timer);
    window.removeEventListener('focus', refresh);
  };
}

// Only views with rolling due dates need a new result when the account's day changes.
export function useFilterDay(filters: FilterSet | null | undefined) {
  const active = hasRollingDueFilter(filters);
  return useSyncExternalStore(active ? subscribe : inactive, active ? displayDay : noDay, noDay);
}
