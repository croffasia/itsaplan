import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { Button } from '@/components/ui/button';
import AgentCreateFirst from '@/components/common/agent-chat/AgentCreateFirst';
import { EmptyState } from '@/components/common/page/EmptyState';
import SectionPageView from '@/components/common/page/SectionPageView';
import RequirePermission from '@/components/common/permissions/RequirePermission';
import { usePaging } from '@/hooks/usePaging';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import {
  useAgentScheduleAgents,
  useAgentScheduleTypes,
  useAgentSchedules,
} from '@/services/agentSchedules.service';
import { useAgentDirectory } from '@/hooks/useProjectAgents';
import { useSettingsCan } from '../../context/settingsPermission';
import { useScheduleFilters } from '../../hooks/useScheduleFilters';
import { SettingsScheduleEditor } from './SettingsScheduleEditor';
import { SettingsScheduleNewButton } from './SettingsScheduleNewButton';
import { SettingsScheduleRunsSheet } from './SettingsScheduleRunsSheet';
import { useHistorySchedule } from '../../hooks/useHistorySchedule';
import SettingsSchedulesEmpty from './SettingsSchedulesEmpty';
import { SettingsSchedulesList } from './SettingsSchedulesList';
import SettingsSchedulesToolbar from './SettingsSchedulesToolbar';

// A project's schedules, as the notes list lays out its boards: the search and the filters in the
// header, the rows a page at a time. While there is none and nothing is filtered, the empty state
// carries the action that creates one in place of the header.
export default function SettingsSchedules({ project }: { project: ProjectDetail }) {
  const t = useTranslations('settings.schedules');
  const text = useSettingsSectionText()('schedules');
  const projectKey = project.project.ref;
  const can = useSettingsCan();
  const reads = can('read');
  const paging = usePaging();
  const types = useAgentScheduleTypes().data;
  const scheduleAgents = useAgentScheduleAgents(projectKey, reads).data;
  const filters = useScheduleFilters({ types, agents: scheduleAgents }, paging);
  const schedulesQuery = useAgentSchedules(projectKey, filters.filter, paging.params, reads);
  const agentsQuery = useAgentDirectory();
  const agents = agentsQuery.data ?? [];
  const [editing, setEditing] = useState<AgentSchedule | 'new' | null>(null);
  const [history, setHistory] = useHistorySchedule(schedulesQuery.data?.items);

  const empty =
    schedulesQuery.data?.total === 0 && !filters.filtered && !schedulesQuery.isPlaceholderData;
  const listed = agents.length > 0 && schedulesQuery.data && !schedulesQuery.isError && !empty;
  const create = can('create') ? () => setEditing('new') : undefined;
  const columnName = (columnId: number | null) =>
    project.columns.find((column) => column.id === columnId)?.name ?? null;

  function renderBody() {
    if (agentsQuery.isError) {
      return (
        <EmptyState title={t('loadFailed')} description={t('loadFailedHint')}>
          <Button size="sm" variant="outline" onClick={() => void agentsQuery.refetch()}>
            {t('tryAgain')}
          </Button>
        </EmptyState>
      );
    }
    if (agentsQuery.isLoading) return <ListSkeleton rowClassName="h-12" />;
    if (agents.length === 0) {
      return (
        <SettingsSchedulesEmpty>
          <AgentCreateFirst hint={t('needsAgent')} teamId={project.project.teamId} />
        </SettingsSchedulesEmpty>
      );
    }
    return (
      <SettingsSchedulesList
        query={schedulesQuery}
        filters={filters}
        paging={paging}
        empty={
          <SettingsSchedulesEmpty>
            {create ? (
              <SettingsScheduleNewButton onClick={create} />
            ) : (
              <p className="text-muted-foreground">{t('emptyAsk')}</p>
            )}
          </SettingsSchedulesEmpty>
        }
        projectKeyOf={() => projectKey}
        can={(_schedule, action) => can(action)}
        columnName={(schedule) => columnName(schedule.columnId)}
        onEdit={setEditing}
        onHistory={setHistory}
      />
    );
  }

  return (
    <SectionPageView
      title={text.label}
      description={text.description}
      docs="schedules"
      toolbar={listed && <SettingsSchedulesToolbar filters={filters} onCreate={create} />}
      wide
    >
      <RequirePermission resource="agent_schedules" action="read">
        {renderBody()}
      </RequirePermission>

      {editing && (
        <SettingsScheduleEditor
          key={editing === 'new' ? 'new' : editing.id}
          project={project}
          agents={agents}
          schedule={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}

      <SettingsScheduleRunsSheet
        projectKey={projectKey}
        schedule={history}
        canEdit={can('edit')}
        columnName={columnName(history?.columnId ?? null)}
        onClose={() => setHistory(null)}
      />
    </SectionPageView>
  );
}
