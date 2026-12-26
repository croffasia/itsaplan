import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { useDeleteCycle } from '@/services/cycles.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { emphasis } from '@/utils/emphasis';

// Confirm deleting a cycle. The issues it holds are not deleted with it — they stay
// in their projects without a cycle.
export default function DeleteCycleDialog({
  cycle,
  onClose,
  onDeleted,
}: {
  cycle: Cycle;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations('cycles.delete');
  const tCommon = useTranslations('common');
  const del = useDeleteCycle();

  return (
    <ConfirmDialog
      title={t('title')}
      confirmLabel={tCommon('delete')}
      onConfirm={async () => {
        await del.mutateAsync(cycle.id);
        onClose();
        onDeleted();
      }}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        {t.rich('description', { cycle: cycle.name, count: cycle.progress.total, ...emphasis })}
      </p>
    </ConfirmDialog>
  );
}
