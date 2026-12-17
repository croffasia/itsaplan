'use client';

import { useTranslations } from 'next-intl';
import type { ListedCycle } from '@/lib/api/endpoints/cycles';
import HealthBadge from '@/components/common/HealthBadge';
import { healthColor } from '@/utils/initiativeMeta';
import { cycleHealth } from '../../utils/cycleHealth';

// How a cycle is going: a running one against its pace, an upcoming one only when it holds
// more than usual. Anything else is a dash.
export default function CycleHealthCell({ cycle }: { cycle: ListedCycle }) {
  const t = useTranslations('cycles');
  const health = cycleHealth(cycle);
  if (health) return <HealthBadge health={health} />;
  if (cycle.overCapacity) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <span
          className="inline-block size-2.5 rounded-full"
          style={{ backgroundColor: healthColor('at_risk') }}
        />
        {t('overCapacity')}
      </span>
    );
  }
  return <span className="text-xs text-muted-foreground">—</span>;
}
