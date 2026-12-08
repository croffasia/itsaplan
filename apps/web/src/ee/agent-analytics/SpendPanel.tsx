'use client';

import { useTranslations } from 'next-intl';
import BarList from '@/features/agent-analytics/components/BarList';
import Panel from '@/features/agent-analytics/components/Panel';
import { formatCost, formatCount } from '@/features/agent-analytics/utils/format';
import type { Spend } from './useAgentAnalyticsExtras';

// A list of what each entry spent, ranked by cost and then tokens, as the API orders it.
export default function SpendPanel({
  title,
  description,
  rows,
}: {
  title: string;
  description: string;
  rows: (Spend & { key: string; label: string })[];
}) {
  const t = useTranslations('zuna.agentAnalytics');
  return (
    <Panel title={title} description={description}>
      <BarList
        empty={t('empty')}
        rows={rows.map((row) => ({
          key: row.key,
          label: `${row.label} · ${t('runs', { count: row.runs })}`,
          value: row.cost ?? row.inputTokens + row.outputTokens,
          trailing:
            row.cost != null
              ? formatCost(row.cost)
              : formatCount(row.inputTokens + row.outputTokens),
        }))}
      />
    </Panel>
  );
}
