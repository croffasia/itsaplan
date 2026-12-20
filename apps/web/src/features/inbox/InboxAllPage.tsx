'use client';

import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHomeScope } from '@/hooks/useHomeScope';
import HomeScopeFilter from '@/components/common/home-scope/HomeScopeFilter';
import InboxView from './components/InboxView';

// The inbox of the workspace (/acme/-/inbox): the notifications of the teams and projects its
// own filter picks, or, with none picked, of the whole workspace with its team and workspace
// pages.
export default function InboxAllPage() {
  const t = useTranslations('nav');
  useDocumentTitle(t('allInbox'));
  const { data: session } = useSession();
  const scope = useHomeScope(session?.user.id ?? '', 'inbox');

  if (!scope.loaded) return null;
  return (
    <InboxView
      filterKey="all"
      scope={scope.inbox}
      across={{ filter: <HomeScopeFilter state={scope} align="start" />, paths: scope.paths }}
    />
  );
}
