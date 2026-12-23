'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { MemberKind } from '@/lib/api/endpoints/members';
import { EmptyState } from '@/components/common/page/EmptyState';

// A list of members with nobody in it: `noAgents` stands for its agents.
export default function MembersEmptyState({
  kind,
  searching,
  noAgents,
}: {
  kind: MemberKind;
  searching: boolean;
  noAgents: ReactNode;
}) {
  const t = useTranslations('members.empty');

  if (searching) {
    return <EmptyState title={t('search.title')} description={t(`search.${kind}`)} />;
  }

  if (kind === 'agent') return noAgents;

  return <EmptyState title={t(`${kind}.title`)} description={t(`${kind}.description`)} />;
}
