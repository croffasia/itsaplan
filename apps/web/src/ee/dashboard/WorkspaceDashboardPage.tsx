'use client';

import { useTranslations } from 'next-intl';
import SectionPageView from '@/components/common/page/SectionPageView';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/utils/dates';
import { formatMinutes } from '@/utils/estimate';
import DashboardBars from './DashboardBars';
import DashboardBlock from './DashboardBlock';
import DashboardFigures from './DashboardFigures';
import DashboardList from './DashboardList';
import WorkspaceDashboardSummary from './WorkspaceDashboardSummary';
import { useWorkspaceDashboard } from './useWorkspaceDashboard';

export default function WorkspaceDashboardPage({ workspaceId }: { workspaceId: number }) {
  const t = useTranslations('sections.previews.dashboard');
  const tz = useTranslations('zuna.dashboard');
  const { data } = useWorkspaceDashboard(workspaceId);

  return (
    <SectionPageView title={t('title')} description={t('description')} wide>
      {!data ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <div className="flex flex-col gap-10">
          <WorkspaceDashboardSummary summary={data.summary} />
          <div className="grid gap-x-12 gap-y-10 lg:grid-cols-12">
            <DashboardBlock title={t('blocks.agents')} className="lg:col-span-7">
              <DashboardFigures
                figures={[
                  { value: String(data.agents.runs), label: tz('runs') },
                  { value: String(data.agents.failed), label: tz('failed') },
                ]}
              />
              <DashboardBars
                days={data.agents.days}
                format={(count) => tz('runCount', { count })}
              />
              <DashboardList
                rows={data.agents.top.map((agent) => ({
                  key: agent.id,
                  title: agent.name,
                  detail: agent.teamName,
                  value: tz('runCount', { count: agent.runs }),
                }))}
              />
            </DashboardBlock>
            <DashboardBlock title={t('blocks.schedules')} className="lg:col-span-5">
              <DashboardList
                rows={data.schedules.map((schedule) => ({
                  key: schedule.id,
                  title: schedule.name,
                  detail: `${schedule.agentName} · ${schedule.projectKey}`,
                  value: schedule.nextRunAt ? formatDateTime(schedule.nextRunAt) : '',
                }))}
              />
            </DashboardBlock>
            <DashboardBlock title={t('blocks.time')} className="lg:col-span-7">
              <DashboardFigures
                figures={[
                  { value: formatMinutes(data.time.minutes), label: tz('logged') },
                  { value: String(data.time.people), label: tz('people') },
                ]}
              />
              <DashboardBars days={data.time.days} format={formatMinutes} />
              <DashboardList
                rows={data.time.top.map((person) => ({
                  key: person.userId,
                  title: person.name,
                  detail: '',
                  value: formatMinutes(person.minutes),
                }))}
              />
            </DashboardBlock>
            <DashboardBlock title={t('blocks.flow')} className="lg:col-span-5">
              <DashboardFigures
                figures={[
                  { value: String(data.flow.created), label: tz('created') },
                  { value: String(data.flow.closed), label: tz('closed') },
                ]}
              />
            </DashboardBlock>
            <DashboardBlock title={t('blocks.projects')} className="lg:col-span-7">
              <DashboardList
                rows={data.projects.map((project) => ({
                  key: project.id,
                  title: project.name,
                  detail: `${project.key} · ${project.teamName}`,
                  value: tz('changeCount', { count: project.changes }),
                }))}
              />
            </DashboardBlock>
            <DashboardBlock title={t('blocks.teams')} className="lg:col-span-5">
              <DashboardList
                rows={data.teams.map((team) => ({
                  key: team.id,
                  title: team.name,
                  detail: '',
                  value: tz('changeCount', { count: team.changes }),
                }))}
              />
            </DashboardBlock>
          </div>
          <p className="text-xs text-muted-foreground">{tz('window')}</p>
        </div>
      )}
    </SectionPageView>
  );
}
