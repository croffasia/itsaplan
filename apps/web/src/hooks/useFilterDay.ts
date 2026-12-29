import { useSyncExternalStore } from 'react';
import { displayDaySnapshot, onDisplayTimezoneChange, zoneOffsetMs } from '@/utils/dates';
import { hasRollingDueFilter, type FilterSet } from '@/utils/filters';

const noDay = () => undefined;
const inactive = () => noDay;

function nextDayStart() {
  const now = new Date();
  now.setUTCMilliseconds(0);
  const offset = zoneOffsetMs(now);
  const local = new Date(now.getTime() + offset);
  const midnight = local.setUTCHours(24, 0, 0, 0);
  const first = midnight - offset;
  const adjusted = midnight - zoneOffsetMs(new Date(first));
  // When 00:00 is skipped, applying the new offset takes us back into today.
  // The original estimate is the instant the clock jumps into tomorrow.
  if (adjusted < first && adjusted + zoneOffsetMs(new Date(adjusted)) < midnight) return first;
  return adjusted;
}

function subscribe(onChange: () => void) {
  let timer: number;
  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(refresh, nextDayStart() - Date.now());
  }
  function refresh() {
    schedule();
    onChange();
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
  return useSyncExternalStore(
    active ? subscribe : inactive,
    active ? displayDaySnapshot : noDay,
    noDay,
  );
}
