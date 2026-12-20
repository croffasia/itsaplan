'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import ScopedBoard from '@/features/work-items/components/ScopedBoard';
import { INITIATIVE_BOARD_STORE_KEY } from '../../utils/board';
import InitiativeAddIssue from './InitiativeAddIssue';
import InitiativeIssuesEmpty from './InitiativeIssuesEmpty';

// The initiative's issues on the work items board: in a project its issues there; under Home
// those of the projects holding them, merged as on a board in Home. An existing issue can be
// added at any time; with none, an empty state offers that. Under Home the API refuses an
// issue the person may not change.
export default function InitiativeIssuesBoard({ initiative }: { initiative: Initiative }) {
  const t = useTranslations('initiatives.issuesEmpty');
  const { project } = useShell();
  const { can } = usePermissions();
  const projectKey = project && !project.merged ? project.project.ref : null;
  const canAdd = projectKey == null || can('work_items', 'edit');

  const empty = project
    ? !project.issues.some((issue) => issue.initiative?.id === initiative.id)
    : initiative.projects.length === 0;
  if (empty) {
    return (
      <InitiativeIssuesEmpty initiativeId={initiative.id} projectKey={projectKey} canAdd={canAdd} />
    );
  }
  return (
    <ScopedBoard
      storeKey={INITIATIVE_BOARD_STORE_KEY}
      scope={{ field: 'initiative', id: initiative.id }}
      defaults={{ initiativeId: initiative.id }}
      widthScope="initiatives"
      actions={
        canAdd && (
          <InitiativeAddIssue
            initiativeId={initiative.id}
            projectKey={projectKey}
            trigger={(open) => (
              <Button variant="ghost" size="sm" className="h-9 gap-1.5" onClick={open}>
                <Plus className="size-4" />
                {t('addExisting')}
              </Button>
            )}
          />
        )
      }
    />
  );
}
