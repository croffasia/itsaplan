'use client';

import { useTranslations } from 'next-intl';
import BarList from '@/features/agent-analytics/components/BarList';
import Panel from '@/features/agent-analytics/components/Panel';
import type { AgentAnalyticsExtras } from './useAgentAnalyticsExtras';

export default function ToolsPanel({ tools }: { tools: AgentAnalyticsExtras['tools'] }) {
  const t = useTranslations('agentAnalytics.preview.tools');
  const tz = useTranslations('zuna.agentAnalytics');
  return (
    <Panel title={t('title')} description={t('description')}>
      <BarList
        empty={tz('empty')}
        rows={tools.map((tool) => ({
          key: tool.name,
          label: tool.name,
          value: tool.calls,
          trailing: tool.failed
            ? tz('callsFailed', { calls: tool.calls, failed: tool.failed })
            : tz('calls', { count: tool.calls }),
        }))}
      />
    </Panel>
  );
}
