import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import type { Page } from '@/lib/api/core/paging';
import type { Project } from '@/lib/api/endpoints/projects';
import type { PermissionAction } from '@/lib/api/endpoints/roles';
import type { Paging } from '@/hooks/usePaging';
import ListPager from '@/components/common/ListPager';
import {
  useCancelAgentScheduleRuns,
  useDeleteAgentSchedule,
  useRunAgentSchedule,
  useUpdateAgentSchedule,
} from '@/services/agentSchedules.service';
import { DialogPlaceProvider, useDialogPlace } from '@/context/dialogPlace';
import { emphasis } from '@/utils/emphasis';
import { projectPlace } from '@/utils/dialogPlace';
import SettingsConfirmDeleteDialog from '../crud/SettingsConfirmDeleteDialog';
import { SettingsSchedulesTable } from './SettingsSchedulesTable';

// Where the rows of a list of schedules act and what they show: a project's schedules, or,
// under Home, those of the projects it covers (`projectOf`). Each row acts in the schedule's own
// project (`projectKeyOf`), by the rights the person has there (`can`).
export interface ScheduleRowsSource {
  projectKeyOf: (schedule: AgentSchedule) => string | undefined;
  projectOf?: (schedule: AgentSchedule) => Project | undefined;
  can: (schedule: AgentSchedule, action: PermissionAction) => boolean;
  columnName: (schedule: AgentSchedule) => string | null;
  onEdit: (schedule: AgentSchedule) => void;
  onHistory: (schedule: AgentSchedule) => void;
}

// A page of schedules with its pager, each row paused or resumed, run, its waiting runs
// canceled, or deleted once the person confirms.
export function SettingsScheduleRows({
  page,
  paging,
  projectKeyOf,
  projectOf,
  can,
  columnName,
  onEdit,
  onHistory,
}: ScheduleRowsSource & { page: Page<AgentSchedule>; paging: Paging }) {
  const t = useTranslations('settings.schedules');
  const update = useUpdateAgentSchedule();
  const run = useRunAgentSchedule();
  const cancelPending = useCancelAgentScheduleRuns();
  const remove = useDeleteAgentSchedule();
  const [deleting, setDeleting] = useState<AgentSchedule | null>(null);
  const pagePlace = useDialogPlace();
  const deletingFrom = deleting && projectOf?.(deleting);

  const act = (schedule: AgentSchedule, action: (projectKey: string) => void) => {
    const projectKey = projectKeyOf(schedule);
    if (projectKey) action(projectKey);
  };

  return (
    <>
      <SettingsSchedulesTable
        schedules={page.items}
        projectOf={projectOf}
        can={can}
        columnName={columnName}
        runningId={run.isPending ? (run.variables?.id ?? null) : null}
        onToggle={(schedule) =>
          act(schedule, (projectKey) =>
            update.mutate({
              projectKey,
              id: schedule.id,
              patch: { status: schedule.status === 'active' ? 'paused' : 'active' },
            }),
          )
        }
        onRun={(schedule) =>
          act(schedule, (projectKey) => run.mutate({ projectKey, id: schedule.id }))
        }
        onCancelPending={(schedule) =>
          act(schedule, (projectKey) =>
            cancelPending.mutate({ projectKey, scheduleId: schedule.id }),
          )
        }
        onHistory={onHistory}
        onEdit={onEdit}
        onDelete={setDeleting}
      />
      <ListPager paging={paging} total={page.total} />
      {deleting && (
        <DialogPlaceProvider value={deletingFrom ? projectPlace(deletingFrom) : pagePlace}>
          <SettingsConfirmDeleteDialog
            title={t('delete')}
            confirmLabel={t('delete')}
            message={t.rich('deleteMessage', {
              name: deleting.name,
              v: emphasis.b,
            })}
            onClose={() => setDeleting(null)}
            onConfirm={async () => {
              const projectKey = projectKeyOf(deleting);
              if (projectKey) await remove.mutateAsync({ projectKey, id: deleting.id });
              setDeleting(null);
            }}
          />
        </DialogPlaceProvider>
      )}
    </>
  );
}
