import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// The dialog's footer: how many items are left, and the moves. The move of every issue
// waits for the last tick; while some are left, the ready ones can go on their own.
export default function ChecklistGateFooter({
  left,
  total,
  readyCount,
  columnName,
  busy,
  onCancel,
  onMoveReady,
  onMoveAll,
}: {
  left: number;
  total: number;
  readyCount: number;
  columnName: string;
  busy: boolean;
  onCancel: () => void;
  onMoveReady: () => void;
  onMoveAll: () => void;
}) {
  const t = useTranslations('common.checklistGate');
  const tCommon = useTranslations('common');

  return (
    <div className="flex items-center gap-2 border-t border-border px-6 py-3">
      <span
        className={cn(
          'text-sm tabular-nums',
          left === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
        )}
      >
        {left === 0 ? t('allTicked') : t('left', { count: left })}
      </span>
      <span className="flex-1" />
      <Button variant="ghost" onClick={onCancel} disabled={busy}>
        {tCommon('cancel')}
      </Button>
      {left > 0 && readyCount > 0 && (
        <Button variant="ghost" onClick={onMoveReady} disabled={busy}>
          {t('moveReady', { count: readyCount })}
        </Button>
      )}
      <Button onClick={onMoveAll} disabled={busy || left > 0}>
        {total > 1 ? t('moveAll', { count: total }) : t('title', { column: columnName })}
      </Button>
    </div>
  );
}
