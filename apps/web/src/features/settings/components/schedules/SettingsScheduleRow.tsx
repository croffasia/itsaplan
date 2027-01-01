import {
  Ban,
  History,
  MessageSquareText,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  RotateCw,
  Trash,
  Zap,
} from 'lucide-react';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import type { PermissionAction } from '@/lib/api/endpoints/roles';
import type { Project } from '@/lib/api/endpoints/projects';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TableCell, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import NeedsProLink from '@/components/common/NeedsProLink';
import TeamMark from '@/components/common/TeamMark';
import AgentIcon from '@/components/common/agent-chat/AgentIcon';
import SettingsIconButton from '../SettingsIconButton';
import { formatUtc } from '../../utils/cronSchedule';
import { SettingsScheduleWhen } from './SettingsScheduleWhen';
import { useTranslations } from 'next-intl';

// A schedule's row. Under Home (`home`) it names the schedule's team and project, and `can`
// answers by the person's rights in that project.
export function SettingsScheduleRow({
  schedule,
  home,
  project,
  can,
  columnName,
  running,
  onToggle,
  onRun,
  onCancelPending,
  onHistory,
  onEdit,
  onDelete,
}: {
  schedule: AgentSchedule;
  home: boolean;
  project: Project | undefined;
  can: (action: PermissionAction) => boolean;
  columnName: string | null;
  running: boolean;
  onToggle: () => void;
  onRun: () => void;
  onCancelPending: () => void;
  onHistory: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('settings.schedules');
  // An unsupported schedule shows what it was set up to do and can be deleted, nothing more.
  const canEdit = can('edit') && schedule.supported;
  return (
    <TableRow className="group/item cursor-pointer" onClick={onHistory}>
      <TableCell className="px-3 py-3 whitespace-normal">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className={cn(
              'mt-[7px] size-2 shrink-0 rounded-full',
              statusDotClass(schedule.supported ? schedule.status : 'paused'),
            )}
            title={t(statusTitleKey(schedule))}
          />
          {schedule.prompt && (
            <Popover>
              <Tooltip>
                <TooltipTrigger asChild>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MessageSquareText className="size-4" />
                    </Button>
                  </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent>{t('viewTask')}</TooltipContent>
              </Tooltip>
              <PopoverContent align="start" className="w-80">
                <p className="text-xs font-medium text-muted-foreground">{t('task')}</p>
                <p className="mt-1.5 text-sm whitespace-pre-wrap">{schedule.prompt}</p>
              </PopoverContent>
            </Popover>
          )}
          <div className="flex min-w-0 flex-col gap-0.5 pt-1">
            <span className="truncate text-sm font-medium">{schedule.name}</span>
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <AgentIcon image={schedule.agentImage} className="size-3.5 shrink-0" />
              <span className="truncate">{schedule.agentName}</span>
            </span>
          </div>
        </div>
      </TableCell>
      {home && (
        <>
          <TableCell className="px-3 py-3">
            {project && (
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <TeamMark name={project.teamName} image={project.teamImage} small />
                <span dir="auto" className="truncate">
                  {project.teamName}
                </span>
              </div>
            )}
          </TableCell>
          <TableCell className="px-3 py-3">
            {project && (
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span dir="ltr" className="shrink-0 font-mono text-xs text-muted-foreground">
                  {project.key}
                </span>
                <span dir="auto" className="truncate">
                  {project.name}
                </span>
              </div>
            )}
          </TableCell>
        </>
      )}
      <TableCell className="px-3 py-3 whitespace-normal">
        <SettingsScheduleWhen schedule={schedule} columnName={columnName} />
        {!schedule.supported && (
          <NeedsProLink
            feature="schedules"
            label={t('unavailable')}
            hint={t('unavailableHint')}
            className="mt-1.5"
          />
        )}
      </TableCell>
      <TableCell className="px-3 py-3 text-sm whitespace-normal tabular-nums">
        <NextRun schedule={schedule} />
      </TableCell>
      <TableCell className="px-3 py-3 whitespace-normal">
        {schedule.lastRunStatus ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span
                className={cn('size-2 shrink-0 rounded-full', runDotClass(schedule.lastRunStatus))}
              />
              <span className="text-sm">{t(`runStatus.${schedule.lastRunStatus}`)}</span>
            </div>
            {schedule.lastRunAt && (
              <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                {formatUtc(schedule.lastRunAt)}
              </p>
            )}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">{t('noRunsShort')}</span>
        )}
      </TableCell>
      <TableCell className="px-3 py-3">
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {canEdit && (
            <SettingsIconButton
              title={schedule.status === 'active' ? t('pause') : t('resume')}
              onClick={onToggle}
            >
              {schedule.status === 'active' ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </SettingsIconButton>
          )}
          <SettingsIconButton title={t('runHistory')} onClick={onHistory}>
            <History className="size-4" />
          </SettingsIconButton>
          {(can('edit') || can('delete')) && (
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 text-muted-foreground hover:text-foreground sm:size-8"
                    >
                      <MoreHorizontal className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>{t('moreActions')}</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end">
                {canEdit && schedule.canTrigger && schedule.type === 'cron' && (
                  <DropdownMenuItem
                    className="min-h-11 sm:min-h-8"
                    disabled={running}
                    onSelect={onRun}
                  >
                    {running ? <RotateCw className="animate-spin" /> : <Zap />}
                    {t('runNow')}
                  </DropdownMenuItem>
                )}
                {can('edit') && schedule.canTrigger && schedule.pendingRuns > 0 && (
                  <DropdownMenuItem className="min-h-11 sm:min-h-8" onSelect={onCancelPending}>
                    <Ban />
                    {t('cancelPending', { count: schedule.pendingRuns })}
                  </DropdownMenuItem>
                )}
                {canEdit && (
                  <DropdownMenuItem className="min-h-11 sm:min-h-8" onSelect={onEdit}>
                    <Pencil />
                    {t('edit')}
                  </DropdownMenuItem>
                )}
                {can('delete') && canEdit && <DropdownMenuSeparator />}
                {can('delete') && (
                  <DropdownMenuItem
                    className="min-h-11 sm:min-h-8"
                    variant="destructive"
                    onSelect={onDelete}
                  >
                    <Trash />
                    {t('delete')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function NextRun({ schedule }: { schedule: AgentSchedule }) {
  const t = useTranslations('settings.schedules');
  // A paused cron schedule keeps its next time, which does not fire.
  const idle = schedule.status === 'paused' && schedule.nextRunAt != null;
  if (!schedule.supported || idle) return <span className="text-xs text-muted-foreground">—</span>;
  if (schedule.nextRunAt) return formatUtc(schedule.nextRunAt);
  return (
    <span className="text-xs whitespace-normal text-muted-foreground">
      {schedule.type === 'status' ? t('nextRunOnStatus') : t('nextRunOnTrigger')}
    </span>
  );
}

function statusTitleKey(schedule: AgentSchedule) {
  if (!schedule.supported) return 'unavailableHint';
  return schedule.status === 'active' ? 'statusActive' : 'statusPaused';
}

function statusDotClass(status: AgentSchedule['status']): string {
  return status === 'active' ? 'bg-emerald-500' : 'bg-muted-foreground/40';
}

function runDotClass(status: NonNullable<AgentSchedule['lastRunStatus']>): string {
  if (status === 'success') return 'bg-emerald-500';
  if (status === 'failed') return 'bg-red-500';
  if (status === 'canceled') return 'bg-muted-foreground/40';
  return 'bg-amber-500';
}
