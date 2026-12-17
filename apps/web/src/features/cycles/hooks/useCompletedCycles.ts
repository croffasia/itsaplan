import type { Cycle } from '@/lib/api/endpoints/cycles';
import { useCompletedCyclesQuery, type CyclesSource } from '@/services/cycles.service';

// The finished cycles loaded so far, newest first, as one list.
export function useCompletedCycles(source: CyclesSource | null): {
  items: Cycle[];
  isLoading: boolean;
} {
  const query = useCompletedCyclesQuery(source);
  return {
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    isLoading: query.isLoading,
  };
}
