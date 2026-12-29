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
  const t = useTranslations('cycles');
  const tCommon = useTranslations('common');
  const del = useDeleteCycle();
  const { total, hidden } = cycle.progress;

  return (
    <ConfirmDialog
      title={t('delete.title')}
      confirmLabel={tCommon('delete')}
      onConfirm={async () => {
        await del.mutateAsync(cycle.id);
        onClose();
        onDeleted();
      }}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        {t.rich('delete.description', { cycle: cycle.name, count: total + hidden, ...emphasis })}
      </p>
      {hidden > 0 && (
        <p className="text-sm text-muted-foreground">{t('hiddenIssues', { count: hidden })}</p>
      )}
    </ConfirmDialog>
  );
}
