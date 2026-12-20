'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { DiscussionListItem, DiscussionRef } from '@/lib/api/endpoints/discussions';
import SearchInput from '@/components/common/SearchInput';
import ShowMoreButton from '@/components/common/ShowMoreButton';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDiscussionsQuery } from '@/services/discussions.service';
import { DISCUSSION_GROUPS, discussionGroup } from '@/utils/discussionGroup';
import DiscussionsListItem from './DiscussionsListItem';

// The discussions the viewer follows, found by title or key: the unread ones on top, the rest
// by the day of their newest message, the latest first. Only rows under Unread and Today show
// the date or time of their newest message: the heading says the day of the others.
export default function DiscussionsList({
  workspaceId,
  selected,
  onSelect,
}: {
  workspaceId: number;
  selected: DiscussionRef | null;
  onSelect: (item: DiscussionListItem) => void;
}) {
  const t = useTranslations('discussions');
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 250);
  const query = useDiscussionsQuery(workspaceId, term);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const now = new Date();
  const sections = DISCUSSION_GROUPS.map((group) => ({
    group,
    items: items.filter((item) => discussionGroup(item, now) === group),
  })).filter((section) => section.items.length > 0);

  return (
    <nav aria-label={t('title')} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 px-3.5 pt-3.5 pb-2.5">
        <h1 className="px-1.5 text-[15px] font-semibold">{t('title')}</h1>
        <SearchInput value={search} onChange={setSearch} placeholder={t('search')} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2 pb-3">
        {query.isLoading && <ListSkeleton rows={6} rowClassName="h-14" />}
        {!query.isLoading && items.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {term ? t('noResults') : t('empty.title')}
          </p>
        )}
        {sections.map(({ group, items: grouped }) => (
          <section
            key={group}
            aria-labelledby={`discussions-${group}`}
            className="flex flex-col gap-px"
          >
            <h2
              id={`discussions-${group}`}
              className="px-2.5 pt-3 pb-1 text-xs font-medium text-subtle-foreground"
            >
              {t(`groups.${group}`)}
            </h2>
            {grouped.map((item) => (
              <DiscussionsListItem
                key={`${item.kind}-${item.id}`}
                item={item}
                selected={selected?.kind === item.kind && selected.id === item.id}
                showTime={group === 'unread' || group === 'today'}
                onSelect={() => onSelect(item)}
              />
            ))}
          </section>
        ))}
        {query.hasNextPage && (
          <ShowMoreButton
            loading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          />
        )}
      </div>
    </nav>
  );
}
