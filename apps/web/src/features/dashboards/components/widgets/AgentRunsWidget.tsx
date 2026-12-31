import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { formatDateTime } from '@/utils/dates';
import { issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { AgentRunFeedItem, AnalyticsSource } from '@/lib/api/endpoints/analytics';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { projectOfIssue } from '@/utils/mergedProjects';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAgentRunsQuery } from '../../services/analytics.service';
import WidgetEmpty from './WidgetEmpty';

// The run statuses the feed can be narrowed to. Their labels are messages under
// `dashboards.agentRuns.filters`.
export const STATUS_FILTER = ['all', 'failed', 'pending', 'success'] as const;

function statusVariant(state: AgentRunFeedItem['executionState']) {
  switch (state) {
    case 'success':
      return 'secondary';
    case 'failed':
      return 'destructive';
    default:
      return 'outline';
  }
}

// The feed of AI agent runs, newest first, optionally narrowed to one
// status. Issue-triggered rows link to the issue; scheduled rows show their
// trigger. A failed run shows its error.
export default function AgentRunsWidget({
  source,
  project,
  config,
}: {
  source: AnalyticsSource;
  project: ProjectDetail;
  config: WidgetConfig;
}) {
  const t = useTranslations('dashboards.agentRuns');
  const ws = useWorkspaceSlug();
  const status = config.runStatus ?? null;
  const limit = config.limit ?? 20;
  const { data, isLoading } = useAgentRunsQuery(source, { status, limit });
  const items = data ?? [];

  const caption = t(`filters.${STATUS_FILTER.find((o) => o === (status ?? 'all')) ?? 'all'}`);

  function feed() {
    if (isLoading) {
      return (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      );
    }
    if (items.length === 0) {
      return <WidgetEmpty>{t('empty')}</WidgetEmpty>;
    }
    return (
      <ul className="space-y-2">
        {items.map((r) => {
          const own = projectOfIssue(project, r.projectId).project;
          return (
            <li key={r.id} className="flex items-start gap-2 text-sm">
              <Badge variant={statusVariant(r.executionState)} className="mt-0.5 shrink-0">
                {t(`status.${r.executionState}`)}
              </Badge>
              <div className="min-w-0 flex-1">
                <span className="text-foreground/80">{r.agentName}</span>{' '}
                <span className="text-muted-foreground">{t(`trigger.${r.trigger}`)}</span>{' '}
                {r.issueId != null && r.issueSequence != null && (
                  <Link href={issuePath(ws, own.ref, r.issueSequence)} className="hover:underline">
                    {own.key}-{r.issueSequence}
                  </Link>
                )}
                <span className="ml-1 text-xs text-subtle-foreground">
                  {formatDateTime(r.createdAt)}
                </span>
                {r.status === 'failed' && r.lastError && (
                  <p className="mt-0.5 truncate text-xs text-destructive">{r.lastError}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3">
      <p className="text-xs text-muted-foreground">{caption}</p>
      {feed()}
    </div>
  );
}
