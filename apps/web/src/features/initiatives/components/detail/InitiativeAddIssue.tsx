'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useUpdateIssue } from '@/services/issues.service';
import IssuePickerDialog from '@/components/common/overlay/IssuePickerDialog';

// Adds an existing issue to the initiative `initiativeId`: `trigger` opens the search over the
// issues of the project `projectKey`, or of every project of the workspace without one.
export default function InitiativeAddIssue({
  initiativeId,
  projectKey,
  trigger,
}: {
  initiativeId: number;
  projectKey: string | null;
  trigger: (open: () => void) => ReactNode;
}) {
  const t = useTranslations('initiatives.issuesEmpty');
  const [picking, setPicking] = useState(false);
  const update = useUpdateIssue(null);

  return (
    <>
      {trigger(() => setPicking(true))}
      {picking && (
        <IssuePickerDialog
          projectKey={projectKey}
          title={t('pickTitle')}
          prompt={t('prompt')}
          exclude={(hit) => hit.initiativeId === initiativeId}
          onPick={(hit, ref) => {
            update.mutate({ id: hit.id, patch: { initiativeId }, projectKey: ref });
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}
