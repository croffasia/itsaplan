'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { CYCLE_STATUS_META } from '@/utils/cycleMeta';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { CyclesSource } from '@/services/cycles.service';
import { behindPace, paceShare } from '@/utils/cyclePace';
import { daysLeft } from '@/utils/cycleDates';
import { colorDot } from '@/components/common/fields/colorDot';
import ProgressBar from '@/components/common/ProgressBar';
import CycleActions from '../CycleActions';
import CycleRange from '../CycleRange';
import CycleCapacity from './CycleCapacity';
import TransferIssuesDialog from '../TransferIssuesDialog';
import { cycleHref } from '../../utils/cycleHref';

// The cycle detail header: name, the status its dates put it in, the range, and how
// much of it is done, which opens the Progress tab when `linkProgress`. A running
// cycle's bar also marks where the pace puts it today, and says how far behind it is. A
// team cycle says how many of its issues are in projects the reader does not see. Until
// it finishes, it shows its capacity to whoever reads its issues: the `project` whose
// estimates it is counted in. Editing happens in the overflow menu dialog, and the
// transfer dialog is held here, the way the cycles list holds it.
export default function CycleHeader({
  cycle,
  source,
  linkProgress,
  project,
}: {
  cycle: Cycle;
  source: CyclesSource;
  linkProgress: boolean;
  project: ProjectDetail | null;
}) {
  const t = useTranslations('cycles');
  const ws = useWorkspaceSlug();
  const status = CYCLE_STATUS_META[cycle.status];
  const [transferring, setTransferring] = useState<{ landOnProgress?: boolean } | null>(null);
  const { progress } = cycle;
  const pace = cycle.status === 'active' ? paceShare(cycle) : undefined;
  const { behind } = behindPace(progress.total - progress.canceled, progress.completed, pace ?? 0);
  const done = (
    <span className="flex items-center gap-2">
      <ProgressBar progress={progress} pace={pace} barClassName="w-24" />
      {behind > 0 && <span className="text-xs text-warning">{t('behind', { count: behind })}</span>}
    </span>
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b px-6 py-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{cycle.name}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {colorDot(status.color)}
          {t(`status.${cycle.status}`)}
        </span>
        <span className="text-xs text-muted-foreground">
          <CycleRange cycle={cycle} />
          {cycle.status === 'active' && ` · ${t('daysLeft', { days: daysLeft(cycle) })}`}
        </span>
        {cycle.goal && (
          <span dir="auto" className="max-w-md truncate text-xs text-muted-foreground">
            {cycle.goal}
          </span>
        )}
        {progress.hidden > 0 && (
          <span className="text-xs text-muted-foreground">
            {t('hiddenIssues', { count: progress.hidden })}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        {project && cycle.status !== 'completed' && (
          <CycleCapacity project={project} cycle={cycle} />
        )}
        {linkProgress ? (
          <Link
            href={cycleHref(ws, source, cycle, 'progress')}
            title={t('openProgress')}
            className="rounded-sm"
          >
            {done}
          </Link>
        ) : (
          done
        )}
        <CycleActions
          cycle={cycle}
          source={source}
          onTransfer={(_, landOnProgress) => setTransferring({ landOnProgress })}
        />
      </div>

      {transferring && (
        <TransferIssuesDialog
          cycle={cycle}
          source={source}
          onClose={() => setTransferring(null)}
          landOnProgress={transferring.landOnProgress}
        />
      )}
    </div>
  );
}
