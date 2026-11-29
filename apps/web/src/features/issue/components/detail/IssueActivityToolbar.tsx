import { useIconHover } from '@animateicons/react';
import { ArrowDownUpIcon } from '@animateicons/react/lucide/arrow-down-up-icon';
import { LayersIcon } from '@animateicons/react/lucide/layers-icon';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useFeedCountsQuery } from '../../services/comments.service';
import type { ActivityFeedView, ActivityTab } from '../../hooks/useActivityFeedView';

const TABS = [
  { tab: 'all', label: 'feedTabAll' },
  { tab: 'comments', label: 'feedTabComments' },
  { tab: 'history', label: 'feedTabHistory' },
  { tab: 'worklog', label: 'feedTabWorklog' },
] as const satisfies { tab: ActivityTab; label: string }[];

export default function IssueActivityToolbar({
  issueId,
  view,
  canReadAgentRuns,
}: {
  issueId: number;
  view: ActivityFeedView;
  canReadAgentRuns: boolean;
}) {
  const t = useTranslations('issue');
  const counts = useFeedCountsQuery(issueId).data;
  const statusIcon = useIconHover();
  const orderIcon = useIconHover();

  return (
    <div className="flex items-center gap-2">
      <TabsList variant="line" className="h-8 min-w-0 flex-1 overflow-x-auto">
        {TABS.map(({ tab, label }) => (
          <TabsTrigger key={tab} value={tab} className="text-[13px]">
            {t(label)}
            {counts && (
              <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                {counts[tab]}
              </span>
            )}
          </TabsTrigger>
        ))}
        {canReadAgentRuns && (
          <TabsTrigger value="agentRuns" className="text-[13px]">
            {t('agentRuns.title')}
          </TabsTrigger>
        )}
      </TabsList>
      {view.tab !== 'agentRuns' && (
        <>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={view.grouped}
            title={t('feedGroupByStatus')}
            onClick={() => view.setGrouped(!view.grouped)}
            {...statusIcon.triggerProps}
            className="h-7 gap-1.5 px-2 text-xs text-muted-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
          >
            <LayersIcon ref={statusIcon.ref} size={14} />
            {t('feedStatus')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            title={t('feedChangeOrder')}
            onClick={() => view.setOrder(view.order === 'desc' ? 'asc' : 'desc')}
            {...orderIcon.triggerProps}
            className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
          >
            <ArrowDownUpIcon ref={orderIcon.ref} size={14} />
            {t(view.order === 'desc' ? 'feedNewest' : 'feedOldest')}
          </Button>
        </>
      )}
    </div>
  );
}
