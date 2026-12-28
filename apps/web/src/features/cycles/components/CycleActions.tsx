'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRightLeft,
  CircleCheck,
  MoreHorizontal,
  Pencil,
  SkipForward,
  Trash,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { usePermissions } from '@/hooks/usePermissions';
import { unfinishedCount } from '@/utils/progress';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { usePlannedCyclesQuery, type CyclesSource } from '@/services/cycles.service';
import { useCyclePlace } from '../hooks/useCyclePlace';
import { useCycleRights } from '../hooks/useCycleRights';
import { cycleHref, cyclesHref } from '../utils/cycleHref';
import { sameOwner } from '../utils/cycleOwner';
import CycleFormDialog from './CycleFormDialog';
import DeleteCycleDialog from './DeleteCycleDialog';
import FinishCycleDialog from './FinishCycleDialog';
import StartNextCycleDialog from './StartNextCycleDialog';

// The cycle's overflow menu. Deleting returns to the cycles list; the issues of a
// deleted cycle stay, without one. Finishing a running cycle early and handing over
// to the next one are offered only while it runs — both are final.
//
// The transfer dialog is the caller's to render: finishing a cycle moves it into
// another group of the cycles list, which unmounts this menu along with anything it
// was showing. `onTransfer` asks for the dialog, both from the menu item and once a
// finish leaves unfinished issues behind. A finish lands on the cycle's Progress tab,
// its summary, right away or once that dialog closes (`landOnProgress`); a role that
// may not read issues has no Progress tab and stays where it is.
export default function CycleActions({
  cycle,
  source,
  onTransfer,
}: {
  cycle: Cycle;
  source: CyclesSource;
  onTransfer: (cycle: Cycle, landOnProgress?: boolean) => void;
}) {
  const t = useTranslations('cycles');
  const tCommon = useTranslations('common');
  const { can } = usePermissions();
  const router = useRouter();
  const place = useCyclePlace(cycle);
  const ws = useWorkspaceSlug();
  const [editing, setEditing] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [startingNext, setStartingNext] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // The planned list is ordered by start date, so the first upcoming cycle of the same
  // owner is the one "start next cycle today" hands over to.
  const next = (usePlannedCyclesQuery(source).data ?? []).find(
    (c) => c.status === 'upcoming' && sameOwner(c, cycle),
  );

  const { canEdit, canDelete } = useCycleRights()(cycle);
  if (!canEdit && !canDelete) return null;
  const running = cycle.status === 'active';
  const unfinished = unfinishedCount(cycle.progress);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('options')}
            className="flex items-center rounded p-0.5 text-subtle-foreground hover:text-foreground"
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canEdit && (
            <DropdownMenuItem onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              {tCommon('edit')}
            </DropdownMenuItem>
          )}
          {canEdit && unfinished > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onTransfer(cycle)}>
                <ArrowRightLeft className="size-4" />
                {t('transferIssues', { count: unfinished })}
              </DropdownMenuItem>
            </>
          )}
          {canEdit && running && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setFinishing(true)}>
                <CircleCheck className="size-4" />
                {t('finish.action')}
              </DropdownMenuItem>
              {next && (
                <DropdownMenuItem onClick={() => setStartingNext(true)}>
                  <SkipForward className="size-4" />
                  {t('startNext.action')}
                </DropdownMenuItem>
              )}
            </>
          )}
          {canDelete && (
            <>
              {canEdit && <DropdownMenuSeparator />}
              <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
                <Trash className="size-4" />
                {tCommon('delete')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <DialogPlaceProvider value={place}>
        {editing && (
          <CycleFormDialog cycle={cycle} source={source} onClose={() => setEditing(false)} />
        )}
        {finishing && (
          <FinishCycleDialog
            cycle={cycle}
            onClose={() => setFinishing(false)}
            onFinished={() => {
              const landOnProgress = can('work_items', 'read');
              if (unfinished > 0) onTransfer(cycle, landOnProgress);
              else if (landOnProgress) router.push(cycleHref(ws, source, cycle, 'progress'));
            }}
          />
        )}
        {startingNext && next && (
          <StartNextCycleDialog cycle={cycle} next={next} onClose={() => setStartingNext(false)} />
        )}
        {deleting && (
          <DeleteCycleDialog
            cycle={cycle}
            onClose={() => setDeleting(false)}
            onDeleted={() => router.push(cyclesHref(ws, source))}
          />
        )}
      </DialogPlaceProvider>
    </>
  );
}
