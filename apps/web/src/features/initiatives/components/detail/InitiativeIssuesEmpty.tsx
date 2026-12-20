'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/page/EmptyState';
import InitiativeAddIssue from './InitiativeAddIssue';

// The Issues tab of an initiative that holds no issue here: an existing issue of the project
// `projectKey`, or of any project of the workspace without one, is searched and joins it.
export default function InitiativeIssuesEmpty({
  initiativeId,
  projectKey,
  canAdd,
}: {
  initiativeId: number;
  projectKey: string | null;
  canAdd: boolean;
}) {
  const t = useTranslations('initiatives.issuesEmpty');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <EmptyState title={t('title')} description={t('description')}>
        {canAdd && (
          <InitiativeAddIssue
            initiativeId={initiativeId}
            projectKey={projectKey}
            trigger={(open) => (
              <Button size="sm" onClick={open}>
                <Plus className="size-3.5" />
                {t('add')}
              </Button>
            )}
          />
        )}
      </EmptyState>
    </div>
  );
}
