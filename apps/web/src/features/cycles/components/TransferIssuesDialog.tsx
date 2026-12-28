'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { ApiError } from '@/lib/api/core/client';
import { formatShortDate } from '@/utils/dates';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { emphasis } from '@/utils/emphasis';
import DialogPlaceName from '@/components/common/overlay/DialogPlaceName';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  usePlannedCyclesQuery,
  useTransferCycleIssues,
  type CyclesSource,
} from '@/services/cycles.service';
import { useCyclePlace } from '../hooks/useCyclePlace';
import { cycleHref } from '../utils/cycleHref';
import { sameOwner } from '../utils/cycleOwner';

// Moves the cycle's unfinished issues elsewhere. The target is another cycle their
// project plans into that has not finished yet — for a team cycle, whose issues belong to
// several projects, another cycle of its team — or "No cycle", which leaves them
// unplanned. Finished issues stay on this cycle, so it keeps recording what it delivered.
// Opened by a finish (`landOnProgress`), it goes on to the cycle's Progress tab when it
// closes.
const NO_CYCLE = 'none';

export default function TransferIssuesDialog({
  cycle,
  source,
  onClose,
  landOnProgress,
}: {
  cycle: Cycle;
  source: CyclesSource;
  onClose: () => void;
  landOnProgress?: boolean;
}) {
  const t = useTranslations('cycles.transfer');
  const place = useCyclePlace(cycle);
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const tCommon = useTranslations('common');
  const [target, setTarget] = useState<string>(NO_CYCLE);
  const transfer = useTransferCycleIssues();
  const targets = (usePlannedCyclesQuery(source).data ?? []).filter(
    (c) =>
      c.id !== cycle.id &&
      (sameOwner(c, cycle) || (cycle.teamId == null && 'projectKey' in source)),
  );

  const close = () => {
    onClose();
    if (landOnProgress) router.push(cycleHref(ws, source, cycle, 'progress'));
  };

  const submit = async () => {
    try {
      const { moved } = await transfer.mutateAsync({
        id: cycle.id,
        targetCycleId: target === NO_CYCLE ? null : Number(target),
      });
      toast.success(t('moved', { count: moved }));
      close();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('failed'));
    }
  };

  return (
    <Modal
      title={t('title')}
      description={t.rich('description', { cycle: cycle.name, ...emphasis })}
      scope={place && <DialogPlaceName {...place} />}
      onClose={close}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="transfer-target">{t('moveTo')}</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger id="transfer-target" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CYCLE}>{t('noCycle')}</SelectItem>
              {targets.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.name} ({formatShortDate(c.startDate)} – {formatShortDate(c.endDate)})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            {tCommon('cancel')}
          </Button>
          <Button disabled={transfer.isPending} onClick={() => void submit()}>
            {transfer.isPending ? t('moving') : t('submit')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
