import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Column } from '@/lib/api/endpoints/columns';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import RadioOptions, { type RadioOption } from '@/components/common/inputs/RadioOptions';
import { usePermissions } from '@/hooks/usePermissions';
import { emphasis } from '@/utils/emphasis';
import { useColumnIssueCountQuery, useDeleteColumn } from '../../services/settings.service';
import SettingsDeleteStateTarget from './SettingsDeleteStateTarget';

// Nothing is chosen up front: a state with issues is deleted only once the user picks
// where they go, or picks to delete them. The count comes from the server, so it
// includes the archived issues a delete removes too, and the delete is refused when
// the state holds another number of issues by then.
export default function SettingsDeleteStateDialog({
  project,
  column,
  onClose,
}: {
  project: ProjectDetail;
  column: Column;
  onClose: () => void;
}) {
  const t = useTranslations('settings.states');
  const { can } = usePermissions();
  const countQuery = useColumnIssueCountQuery(project.project.ref, column.id);
  const counts = countQuery.data;
  const otherColumns = project.columns.filter((c) => c.id !== column.id);
  const [action, setAction] = useState<'move' | 'delete' | null>(null);
  const [targetColumnId, setTargetColumnId] = useState<number | null>(null);
  const deleteColumn = useDeleteColumn(project.project.ref);
  const total = counts?.total ?? 0;
  const moving = total > 0 && action === 'move';
  const deleting = total > 0 && action === 'delete';
  const ready =
    counts !== undefined && (total === 0 || deleting || (moving && targetColumnId != null));

  let confirmLabel = t('deleteConfirm');
  if (moving) confirmLabel = t('moveAndDelete');
  else if (deleting) confirmLabel = t('deleteWithIssues', { count: total });

  async function confirm() {
    const body =
      moving && targetColumnId != null
        ? ({ mode: 'move', targetColumnId } as const)
        : ({ mode: 'delete', issueCount: total } as const);
    // A refused delete leaves the dialog open with the new count.
    await deleteColumn.mutateAsync(
      { id: column.id, body },
      { onError: () => countQuery.refetch() },
    );
    onClose();
  }

  const options: RadioOption<'move' | 'delete'>[] = [
    {
      value: 'move',
      label: t('moveIssues'),
      disabled: otherColumns.length === 0 || !can('work_items', 'edit'),
      detail: (
        <SettingsDeleteStateTarget
          columns={otherColumns}
          value={targetColumnId}
          onChange={setTargetColumnId}
        />
      ),
    },
    {
      value: 'delete',
      label: t('deleteIssues'),
      hint: t('deleteIssuesHint', { count: total }),
      destructive: true,
      disabled: !can('work_items', 'delete'),
    },
  ];

  return (
    <ConfirmDialog
      title={t('delete')}
      confirmLabel={confirmLabel}
      confirmDisabled={!ready}
      destructive={deleting}
      onConfirm={confirm}
      onClose={onClose}
    >
      {counts &&
        (total === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t.rich('deleteNoIssues', { name: column.name, ...emphasis })}
          </p>
        ) : (
          <RadioOptions
            name="state-issues"
            legend={
              counts.archived > 0
                ? t.rich('deleteHasArchived', {
                    name: column.name,
                    count: total,
                    archived: counts.archived,
                    ...emphasis,
                  })
                : t.rich('deleteHasIssues', { name: column.name, count: total, ...emphasis })
            }
            legendClassName="mb-3 font-normal text-muted-foreground"
            options={options}
            value={action}
            onSelect={setAction}
          />
        ))}
      {counts && counts.schedules > 0 && (
        <p className="text-sm text-muted-foreground">
          {t('deleteSchedules', { count: counts.schedules })}
        </p>
      )}
    </ConfirmDialog>
  );
}
