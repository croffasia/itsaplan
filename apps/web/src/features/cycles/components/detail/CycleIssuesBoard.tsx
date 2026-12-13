'use client';

import type { Cycle } from '@/lib/api/endpoints/cycles';
import { CYCLE_BOARD_STORE_KEY } from '@/utils/cycleBoard';
import ScopedBoard from '@/features/work-items/components/ScopedBoard';

// The cycle's issues on the work items board. On a finished cycle a new issue is created
// without one: nothing is planned into a cycle that has ended.
export default function CycleIssuesBoard({ cycle }: { cycle: Cycle }) {
  return (
    <ScopedBoard
      storeKey={CYCLE_BOARD_STORE_KEY}
      scope={{ field: 'cycle', id: cycle.id }}
      defaults={cycle.status === 'completed' ? {} : { cycleId: cycle.id }}
      widthScope="cycles"
    />
  );
}
