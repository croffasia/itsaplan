import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePaging } from '@/hooks/usePaging';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import type { MemberKind } from '@/lib/api/endpoints/members';
import { useMembersQuery } from '@/services/members.service';

// The page of a project's members the list shows, with the tab and the search that narrow it.
// The search runs on the server, within the open tab.
export function useMembersList(projectKey: string | null) {
  const t = useTranslations('members');
  const [kind, setKind] = useState<MemberKind>('all');
  const { search, setSearch, term } = useSearchTerm();
  const paging = usePaging();
  const query = useMembersQuery(projectKey, { search: term, kind, ...paging.params });

  return {
    kind,
    onKindChange: (next: string) => {
      setKind(next as MemberKind);
      paging.reset();
    },
    // The placeholder names what the open tab holds, so the search says what it covers.
    search: {
      value: search,
      onChange: (next: string) => {
        setSearch(next);
        paging.reset();
      },
      placeholder: {
        all: t('search.all'),
        human: t('search.people'),
        agent: t('search.agents'),
      }[kind],
    },
    term,
    paging,
    query,
  };
}
