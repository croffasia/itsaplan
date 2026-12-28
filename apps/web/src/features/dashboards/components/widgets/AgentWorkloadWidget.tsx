import { useTranslations } from 'next-intl';
import type { AnalyticsSource } from '@/lib/api/endpoints/analytics';
import { Skeleton } from '@/components/ui/skeleton';
import { useAgentWorkloadQuery } from '../../services/analytics.service';
import WidgetEmpty from './WidgetEmpty';

// Per-agent workload: how many open issues each agent is currently delegated and its
// lifetime run outcomes (success over total). Rows are ordered by delegated load. No
// per-widget config; it always shows every agent of the project, or of the projects.
export default function AgentWorkloadWidget({ source }: { source: AnalyticsSource }) {
  const t = useTranslations('dashboards.agentWorkload');
  const { data, isLoading } = useAgentWorkloadQuery(source);
  // The API types the agent kind as a plain string; one the messages do not carry
  // is shown as it came.
  const kindLabel = (kind: string) =>
    kind === 'external' || kind === 'internal' ? t(`kind.${kind}`) : kind;
  const items = data ?? [];

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-7 w-full" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return <WidgetEmpty>{t('projectIds' in source ? 'emptySeveral' : 'empty')}</WidgetEmpty>;
  }

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          <th className="pb-1.5 font-medium">{t('agent')}</th>
          <th className="pb-1.5 text-right font-medium">{t('delegated')}</th>
          <th className="pb-1.5 text-right font-medium">{t('runs')}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border/50">
        {items.map((a) => (
          <tr key={a.agentId}>
            <td className="min-w-0 py-1.5">
              <span className="block truncate">{a.agentName}</span>
              <span className="text-xs text-muted-foreground">{kindLabel(a.kind)}</span>
            </td>
            <td className="py-1.5 text-right tabular-nums">{a.delegatedOpen}</td>
            <td className="py-1.5 text-right tabular-nums">
              <span>
                {a.runsSuccess}/{a.runsTotal}
              </span>
              {a.runsFailed > 0 && (
                <span className="ml-1 text-xs text-destructive">
                  {t('failed', { count: a.runsFailed })}
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
