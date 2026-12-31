import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import {
  useAgentScheduleRuns,
  useCancelAgentScheduleRuns,
} from '@/services/agentSchedules.service';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import SheetBar, { SHEET_CLASS } from '@/components/common/overlay/SheetBar';
import { cn } from '@/lib/utils';
import { Sheet, SheetContent, SheetDescription } from '@/components/ui/sheet';
import { useScheduleTypeName } from '../../hooks/useScheduleTypeName';
import { formatUtc, parseScheduleInput } from '../../utils/cronSchedule';
import { emailProviderKey } from '../../utils/emailSchedule';
import SettingsScheduleRunsList from './SettingsScheduleRunsList';
import { useTranslations } from 'next-intl';

// A schedule's runs, in a sheet over its list. `canEdit` is whether the person edits the schedules
// of its project, which cancels its runs.
export function SettingsScheduleRunsSheet({
  projectKey,
  schedule,
  canEdit,
  columnName,
  onClose,
}: {
  projectKey: string;
  schedule: AgentSchedule | null;
  canEdit: boolean;
  columnName: string | null;
  onClose: () => void;
}) {
  const t = useTranslations('settings.schedules');
  const tRun = useTranslations('issue.agentRuns');
  const query = useAgentScheduleRuns(projectKey, schedule?.id ?? null);
  const cancelRuns = useCancelAgentScheduleRuns();
  const canCancel = canEdit && schedule?.canTrigger === true;
  const runs = query.isError ? [] : (query.data ?? []);
  const typeName = useScheduleTypeName();
  // A type the hosted build added, which starts when its trigger fires.
  const addedType =
    schedule && !schedule.cron && schedule.type !== 'status' && schedule.type !== 'email'
      ? schedule.type
      : null;
  let when = t('entersColumn', { column: columnName ?? '' });
  if (schedule?.cron) {
    const parsed = parseScheduleInput(schedule.cron);
    when = parsed.ok ? parsed.description : schedule.cron;
  } else if (schedule?.type === 'email') {
    const provider = t(emailProviderKey(schedule.credentialIntegrationKey));
    when = `${t('types.email')} (${schedule.credentialLabel ?? provider})`;
  } else if (addedType) {
    when = typeName(addedType);
  }
  const delayMin = Math.round((schedule?.delaySec ?? 0) / 60);
  let nextRun = t('startsAtOnce');
  if (schedule?.nextRunAt) nextRun = `${t('nextRun')}: ${formatUtc(schedule.nextRunAt)}`;
  else if (schedule?.type === 'email') nextRun = t('nextRunOnEmail');
  else if (addedType) nextRun = t('nextRunOnTrigger');
  else if (delayMin > 0) nextRun = t('startsAfter', { minutes: delayMin });

  function cancel(runId?: number) {
    if (schedule) cancelRuns.mutate({ projectKey, scheduleId: schedule.id, runId });
  }

  return (
    <Sheet open={schedule != null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className={cn(SHEET_CLASS, 'w-full sm:max-w-xl')}>
        <SheetBar title={t('runHistory')} />
        <div className="space-y-1 border-b px-6 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium" dir="auto">
              {schedule?.name}
            </span>
            <Badge
              variant={schedule?.status === 'active' ? 'secondary' : 'outline'}
              className="shrink-0 px-1.5 py-0 text-[10px] font-medium"
            >
              {t(schedule?.status === 'active' ? 'statusActive' : 'statusPaused')}
            </Badge>
          </div>
          <SheetDescription className="flex flex-wrap items-center gap-x-2 text-xs">
            <span>{when}</span>
            <span>·</span>
            <span className="tabular-nums">{nextRun}</span>
          </SheetDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {query.isLoading && <ListSkeleton rows={4} className="px-6 py-4" rowClassName="h-12" />}
          {query.isError && (
            <div className="space-y-2 px-6 py-4">
              <p role="alert" className="text-xs text-destructive">
                {tRun('loadError')}
              </p>
              <Button variant="ghost" onClick={() => void query.refetch()}>
                {tRun('refresh')}
              </Button>
            </div>
          )}
          {query.isSuccess && (
            <SettingsScheduleRunsList
              runs={runs}
              canCancel={canCancel}
              canceling={cancelRuns.isPending}
              onCancel={cancel}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
