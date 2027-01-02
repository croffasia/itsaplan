'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import type { Project } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHasAgents } from '@/hooks/useHasAgents';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import { useHomeScope } from '@/hooks/useHomeScope';
import { usePaging } from '@/hooks/usePaging';
import { projectPlace } from '@/utils/dialogPlace';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';
import {
  useAgentScheduleTypes,
  useWorkspaceAgentScheduleAgents,
  useWorkspaceAgentSchedules,
  useWorkspaceAgentScheduleProjects,
} from '@/services/agentSchedules.service';
import AgentCreateFirst from '@/components/common/agent-chat/AgentCreateFirst';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useHistorySchedule } from './hooks/useHistorySchedule';
import { useScheduleFilters } from './hooks/useScheduleFilters';
import { useScheduleHomePlaces } from './hooks/useScheduleHomePlaces';
import SettingsScheduleHomeEditor from './components/schedules/SettingsScheduleHomeEditor';
import { SettingsScheduleNewButton } from './components/schedules/SettingsScheduleNewButton';
import { SettingsScheduleRunsSheet } from './components/schedules/SettingsScheduleRunsSheet';
import SettingsSchedulesEmpty from './components/schedules/SettingsSchedulesEmpty';
import { SettingsSchedulesList } from './components/schedules/SettingsSchedulesList';
import SettingsSchedulesToolbar from './components/schedules/SettingsSchedulesToolbar';

type Editing = { project: Project; schedule: AgentSchedule } | 'new';

// The agent schedules of the workspace's projects (/<workspace>/-/schedules), over the teams and
// projects the list's filter picks, each row naming its team and project. A schedule is changed,
// run and deleted in its own project, by the person's rights there; a new one is created in a
// project of the scope where they may create schedules, picked in the dialog's header.
export default function SettingsSchedulesHomePage() {
  const t = useTranslations('settings.schedules');
  const tSection = useTranslations('sections.settings.schedules');
  useDocumentTitle(tSection('label'));
  const { data: session } = useSession();
  const scope = useHomeScope(session?.user.id ?? '', 'schedules');
  const { workspace, projects } = useHomeProjects();
  const paging = usePaging();
  const narrowed = pickedHomeScopeOptions(scope.options, scope.scope).length > 0;
  const projectIds = narrowed ? (scope.projectIds ?? []) : null;
  const workspaceId = scope.loaded ? (workspace?.id ?? null) : null;
  const types = useAgentScheduleTypes().data;
  const agents = useWorkspaceAgentScheduleAgents(workspaceId, projectIds).data;
  const listed = useWorkspaceAgentScheduleProjects(workspaceId, projectIds).data;
  const filters = useScheduleFilters({ types, agents }, paging, scope);
  const query = useWorkspaceAgentSchedules(workspaceId, projectIds, filters.filter, paging.params);
  const places = useScheduleHomePlaces(projects, listed);
  const hasAgents = useHasAgents(true);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [history, setHistory] = useHistorySchedule(query.data?.items);

  const historyProject = history ? places.projectOf(history) : undefined;
  const empty = query.data?.total === 0 && !filters.filtered && !query.isPlaceholderData;
  const create = places.creatable.length > 0 ? () => setEditing('new') : undefined;
  // Without a project there is nobody to ask for a schedule.
  const mustAsk = !!listed && !!projects?.length && places.creatable.length === 0;

  return (
    <SectionPageView
      title={tSection('label')}
      description={t('home.subtitle', { workspace: workspace?.name ?? '' })}
      toolbar={
        query.data &&
        !query.isError &&
        !empty && <SettingsSchedulesToolbar filters={filters} onCreate={create} />
      }
      wide
    >
      {!scope.loaded && <ListSkeleton rowClassName="h-12" />}
      {scope.loaded && (
        <SettingsSchedulesList
          query={query}
          filters={filters}
          paging={paging}
          empty={
            <SettingsSchedulesEmpty>
              {hasAgents === false ? (
                <AgentCreateFirst hint={t('needsAgent')} />
              ) : (
                <>
                  {create && <SettingsScheduleNewButton onClick={create} />}
                  {mustAsk && <p className="text-muted-foreground">{t('emptyAsk')}</p>}
                </>
              )}
            </SettingsSchedulesEmpty>
          }
          projectKeyOf={(schedule) => places.projectOf(schedule)?.ref}
          projectOf={places.projectOf}
          can={places.can}
          columnName={places.columnName}
          onEdit={(schedule) => {
            const project = places.projectOf(schedule);
            if (project) setEditing({ project, schedule });
          }}
          onHistory={setHistory}
        />
      )}

      {editing === 'new' && places.creatable.length > 0 && (
        <SettingsScheduleHomeEditor
          projects={places.creatable}
          initialProject={places.creatable[0]}
          onClose={() => setEditing(null)}
        />
      )}
      {editing && editing !== 'new' && (
        <SettingsScheduleHomeEditor
          key={editing.schedule.id}
          projects={[editing.project]}
          initialProject={editing.project}
          schedule={editing.schedule}
          onClose={() => setEditing(null)}
        />
      )}

      <DialogPlaceProvider value={historyProject ? projectPlace(historyProject) : null}>
        <SettingsScheduleRunsSheet
          projectKey={historyProject?.ref ?? ''}
          schedule={historyProject ? history : null}
          canEdit={historyProject ? places.canEditIn(historyProject) : false}
          columnName={places.columnName(history)}
          onClose={() => setHistory(null)}
        />
      </DialogPlaceProvider>
    </SectionPageView>
  );
}
