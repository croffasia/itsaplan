import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { formatShortDate } from '@/utils/dates';
import { unfinishedCount } from '@/utils/progress';
import { useFinishCycle } from '@/services/cycles.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { emphasis } from '@/utils/emphasis';

// Confirm closing a running cycle ahead of its planned end date. The issues stay on
// it, so the caller offers the transfer dialog once this one is through.
export default function FinishCycleDialog({
  cycle,
  onClose,
  onFinished,
}: {
  cycle: Cycle;
  onClose: () => void;
  onFinished: () => void;
}) {
  const t = useTranslations('cycles.finish');
  const finish = useFinishCycle();

  return (
    <ConfirmDialog
      title={t('title')}
      confirmLabel={t('submit')}
      onConfirm={async () => {
        await finish.mutateAsync(cycle.id);
        onClose();
        onFinished();
      }}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        {t.rich('description', {
          cycle: cycle.name,
          date: formatShortDate(cycle.endDate),
          count: unfinishedCount(cycle.progress),
          ...emphasis,
        })}
      </p>
    </ConfirmDialog>
  );
}
