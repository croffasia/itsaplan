import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import type { Project } from '@/lib/api/endpoints/projects';
import type { PermissionAction } from '@/lib/api/endpoints/roles';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import SortableTableHead from '@/components/common/SortableTableHead';
import { SettingsScheduleRow } from './SettingsScheduleRow';
import { useTranslations } from 'next-intl';

// The task, the schedule, the next run and the last run; under Home the team and the project
// after the task. The row's actions take the last column.
const PROJECT_WIDTHS = ['w-[30%]', 'w-[22%]', 'w-[20%]', 'w-[20%]'];
const HOME_WIDTHS = ['w-[24%]', 'w-[12%]', 'w-[14%]', 'w-[17%]', 'w-[14%]', 'w-[13%]'];

interface SettingsSchedulesTableProps {
  schedules: AgentSchedule[];
  // Under Home, the project of each schedule, which adds the team and project columns.
  projectOf?: (schedule: AgentSchedule) => Project | undefined;
  can: (schedule: AgentSchedule, action: PermissionAction) => boolean;
  columnName: (schedule: AgentSchedule) => string | null;
  runningId: number | null;
  onToggle: (schedule: AgentSchedule) => void;
  onRun: (schedule: AgentSchedule) => void;
  onCancelPending: (schedule: AgentSchedule) => void;
  onHistory: (schedule: AgentSchedule) => void;
  onEdit: (schedule: AgentSchedule) => void;
  onDelete: (schedule: AgentSchedule) => void;
}

export function SettingsSchedulesTable({
  schedules,
  projectOf,
  can,
  columnName,
  runningId,
  onToggle,
  onRun,
  onCancelPending,
  onHistory,
  onEdit,
  onDelete,
}: SettingsSchedulesTableProps) {
  const t = useTranslations('settings.schedules');
  const home = projectOf != null;
  const heads = [
    t('task'),
    ...(home ? [t('home.team'), t('home.project')] : []),
    t('schedule'),
    t('nextRun'),
    t('lastRun'),
  ];
  return (
    <Table className={home ? 'min-w-[1240px] table-fixed' : 'min-w-[960px] table-fixed'}>
      <colgroup>
        {(home ? HOME_WIDTHS : PROJECT_WIDTHS).map((width, at) => (
          <col key={at} className={width} />
        ))}
        <col className="w-28" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {heads.map((label) => (
            <SortableTableHead key={label} label={label} sorted={false} dir={undefined} />
          ))}
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {schedules.map((schedule) => (
          <SettingsScheduleRow
            key={schedule.id}
            schedule={schedule}
            home={home}
            project={projectOf?.(schedule)}
            can={(action) => can(schedule, action)}
            columnName={columnName(schedule)}
            running={runningId === schedule.id}
            onToggle={() => onToggle(schedule)}
            onRun={() => onRun(schedule)}
            onCancelPending={() => onCancelPending(schedule)}
            onHistory={() => onHistory(schedule)}
            onEdit={() => onEdit(schedule)}
            onDelete={() => onDelete(schedule)}
          />
        ))}
      </TableBody>
    </Table>
  );
}
