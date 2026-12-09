'use client';

import { useTranslations } from 'next-intl';
import { AgentAnalyticsExtras as CoreAgentAnalyticsExtras } from '@/ce';
import type { AgentAnalyticsScope } from '@/lib/api/endpoints/agentAnalytics';
import LatencyPanel from './agent-analytics/LatencyPanel';
import SpendPanel from './agent-analytics/SpendPanel';
import ToolsPanel from './agent-analytics/ToolsPanel';
import { useAgentAnalyticsExtras } from './agent-analytics/useAgentAnalyticsExtras';
import proEdition from './proEdition';

const TRIGGERS = [
  'chat',
  'mention',
  'delegation',
  'field',
  'schedule',
  'manual',
  'status',
  'event',
  'api',
  'summary',
] as const;

function isTrigger(value: string): value is (typeof TRIGGERS)[number] {
  return (TRIGGERS as readonly string[]).includes(value);
}

// The panels the core shows as a preview, filled in.
export default function AgentAnalyticsExtras(props: { scope: AgentAnalyticsScope; days: number }) {
  if (!proEdition) return <CoreAgentAnalyticsExtras {...props} />;
  return <EditionPanels {...props} />;
}

function EditionPanels({ scope, days }: { scope: AgentAnalyticsScope; days: number }) {
  const t = useTranslations('agentAnalytics.preview');
  const tz = useTranslations('zuna.agentAnalytics');
  const { data } = useAgentAnalyticsExtras(scope, days);
  if (!data) return null;

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <SpendPanel
        title={t('byPerson.title')}
        description={t('byPerson.description')}
        rows={data.people.map((entry) => ({
          ...entry,
          key: entry.userId,
          label: entry.name || tz('deleted'),
        }))}
      />
      <SpendPanel
        title={t('byTrigger.title')}
        description={t('byTrigger.description')}
        rows={data.triggers.map((entry) => ({
          ...entry,
          key: entry.trigger,
          label: isTrigger(entry.trigger) ? tz(`trigger.${entry.trigger}`) : entry.trigger,
        }))}
      />
      <SpendPanel
        title={t('bySchedule.title')}
        description={t('bySchedule.description')}
        rows={data.schedules.map((entry) => ({
          ...entry,
          key: String(entry.scheduleId),
          label: entry.name || tz('deleted'),
        }))}
      />
      <SpendPanel
        title={t('byWorkflow.title')}
        description={t('byWorkflow.description')}
        rows={data.workflows.map((entry) => ({
          ...entry,
          key: String(entry.workflowId),
          label: entry.name || tz('deleted'),
        }))}
      />
      <ToolsPanel tools={data.tools} />
      <LatencyPanel latency={data.latency} hourly={days <= 1} />
    </div>
  );
}
