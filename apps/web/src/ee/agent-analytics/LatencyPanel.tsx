'use client';

import { useTranslations } from 'next-intl';
import BarList from '@/features/agent-analytics/components/BarList';
import Panel from '@/features/agent-analytics/components/Panel';
import { formatShortDate, formatTime } from '@/utils/dates';
import type { AgentAnalyticsExtras } from './useAgentAnalyticsExtras';

function seconds(ms: number): string {
  return ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms / 60_000)}m`;
}

// The 95th percentile per bucket as the bar, with the median beside it. A bucket of an
// hour, on a one-day window, is labelled by its time.
export default function LatencyPanel({
  latency,
  hourly,
}: {
  latency: AgentAnalyticsExtras['latency'];
  hourly: boolean;
}) {
  const t = useTranslations('agentAnalytics.preview.latency');
  const tz = useTranslations('zuna.agentAnalytics');
  return (
    <Panel title={t('title')} description={t('description')}>
      <BarList
        empty={tz('empty')}
        rows={latency.map((entry) => ({
          key: entry.day,
          label: hourly ? formatTime(entry.day) : formatShortDate(entry.day.slice(0, 10)),
          value: entry.p95Ms,
          trailing: `${seconds(entry.p50Ms)} / ${seconds(entry.p95Ms)}`,
        }))}
      />
    </Panel>
  );
}
