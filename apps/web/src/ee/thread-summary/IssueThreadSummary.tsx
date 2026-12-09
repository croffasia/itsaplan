'use client';

import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import Markdown from '@/components/common/Markdown';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import IssueSection from '@/features/issue/components/detail/IssueSection';
import IssueSectionHeading from '@/features/issue/components/detail/IssueSectionHeading';
import { useFeedCountsQuery } from '@/features/issue/services/comments.service';
import { useThreadSummary } from './useThreadSummary';

// A thread this short reads faster than its summary.
const MIN_COMMENTS = 3;

// An AI summary of the issue's comment thread, written when the person asks for it.
export default function IssueThreadSummary({
  project,
  issue,
}: {
  project: ProjectDetail;
  issue: IssueWithWatchers;
}) {
  const t = useTranslations('zuna.threadSummary');
  const { can } = usePermissions(project);
  const { open, toggle } = usePersistedOpen('issue-thread-summary-open');
  const comments = useFeedCountsQuery(issue.id).data?.comments ?? 0;
  const summary = useThreadSummary(issue.id);

  if (!can('ai_agents', 'read') || comments < MIN_COMMENTS) return null;

  function summarize() {
    summary.mutate(undefined, { onSuccess: () => toast.success(t('done')) });
  }

  return (
    <IssueSection collapsed={!open}>
      <IssueSectionHeading
        label={t('title')}
        open={open}
        onToggle={toggle}
        actions={
          open && (
            <Button variant="ghost" size="sm" disabled={summary.isPending} onClick={summarize}>
              <Sparkles />
              {summary.data ? t('again') : t('summarize')}
            </Button>
          )
        }
      />
      {open && (
        <div className="text-sm">
          {summary.isPending && (
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          )}
          {!summary.isPending && summary.data && (
            <>
              <Markdown>{summary.data.summary}</Markdown>
              <p className="mt-2 text-xs text-muted-foreground">
                {t('by', { agent: summary.data.agentName })}
              </p>
            </>
          )}
          {!summary.isPending && !summary.data && (
            <p className="text-xs text-muted-foreground">{t('hint', { count: comments })}</p>
          )}
        </div>
      )}
    </IssueSection>
  );
}
