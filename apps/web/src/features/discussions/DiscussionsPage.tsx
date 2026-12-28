'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { DiscussionRef } from '@/lib/api/endpoints/discussions';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { EmptyState } from '@/components/common/page/EmptyState';
import { cn } from '@/lib/utils';
import { useDiscussionsQuery } from '@/services/discussions.service';
import { homeDiscussionPath, homeDiscussionsPath } from '@/utils/paths';
import DiscussionsDetail from './components/DiscussionsDetail';
import DiscussionsEmpty from './components/DiscussionsEmpty';
import DiscussionsList from './components/DiscussionsList';
import { parseDiscussionParam } from './utils/discussionHref';

// Discussions of the workspace (/acme/-/discussions): the list of followed issues, Docs pages and
// initiatives on the left, the open chat on the right. `?open=issue-42` names the open one.
export default function DiscussionsPage() {
  const t = useTranslations('discussions');
  useDocumentTitle(t('title'));
  const workspaceId = useCurrentWorkspace()?.id;
  const ws = useWorkspaceSlug();
  const router = useRouter();
  const selected = parseDiscussionParam(useSearchParams().get('open'));
  // The list's own query, before a search.
  const count = useDiscussionsQuery(workspaceId ?? null, '').data?.pages[0]?.items.length;

  const open = (ref: DiscussionRef | null) =>
    router.replace(ref ? homeDiscussionPath(ws, ref) : homeDiscussionsPath(ws), { scroll: false });

  if (workspaceId == null) return null;
  if (count === 0 && !selected) return <DiscussionsEmpty />;
  return (
    <div className="flex h-full min-h-0">
      <div
        className={cn(
          'flex w-full min-w-0 flex-col md:max-w-sm md:border-e',
          selected && 'max-md:hidden',
        )}
      >
        <DiscussionsList workspaceId={workspaceId} selected={selected} onSelect={open} />
      </div>
      <main className={cn('flex min-w-0 flex-1 flex-col', !selected && 'max-md:hidden')}>
        {selected && (
          <DiscussionsDetail
            discussionRef={selected}
            workspaceId={workspaceId}
            onBack={() => open(null)}
          />
        )}
        {!selected && count != null && (
          <EmptyState title={t('pick.title')} description={t('pick.description')} />
        )}
      </main>
    </div>
  );
}
