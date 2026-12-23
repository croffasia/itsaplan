'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { usePermissions } from '@/hooks/usePermissions';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { InitiativeScope } from '@/lib/api/endpoints/initiatives';
import { initiativesViewPath, type InitiativesView } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import InitiativeDialog from '@/components/common/overlay/InitiativeDialog';
import SectionPageView from '@/components/common/page/SectionPageView';
import InitiativesEmpty from './components/InitiativesEmpty';
import InitiativesList from './components/list/InitiativesList';
import { useInitiativesEmpty } from './hooks/useInitiativesEmpty';
import { rememberInitiativesView } from './utils/initiativesView';

// A project's initiatives and the global ones holding its issues, as a table or on a
// timeline. Each layout is a route of its own, and the one picked becomes the project's
// remembered layout; the filter stays in the query string. A project with no initiative has only
// the empty state.
export default function InitiativesPage({ view }: { view: InitiativesView }) {
  const t = useTranslations('initiatives');
  const { project } = useShell();
  const { can } = usePermissions();
  const router = useRouter();
  const params = useSearchParams();
  const ws = useWorkspaceSlug();
  const workspace = useCurrentWorkspace();
  const [creating, setCreating] = useState(false);
  const projectKey = project?.project.ref ?? null;
  const scope: InitiativeScope | null = projectKey ? { kind: 'project', projectKey } : null;
  const { isPending, empty } = useInitiativesEmpty(scope);

  if (!project || !projectKey) return null;

  const canCreate = can('initiatives', 'create');

  const changeView = (next: InitiativesView) => {
    rememberInitiativesView(projectKey, next);
    const search = params.toString();
    router.push(`${initiativesViewPath(ws, projectKey, next)}${search ? `?${search}` : ''}`);
  };

  return (
    <SectionPageView
      title={t('title')}
      description={t('projectSubtitle', { project: project.project.name })}
      actions={
        canCreate &&
        !isPending &&
        !empty && (
          <Button size="sm" className="h-8 gap-1.5" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            {t('newInitiative')}
          </Button>
        )
      }
      wide
      fill
    >
      {empty ? (
        <InitiativesEmpty onCreate={canCreate ? () => setCreating(true) : undefined} />
      ) : (
        <InitiativesList
          scope={scope}
          workspaceId={workspace?.id ?? null}
          home={false}
          place={projectKey}
          view={view}
          onView={changeView}
          labels={project.labels}
          toolbarHidden={isPending}
        />
      )}

      {creating && <InitiativeDialog projectKey={projectKey} onClose={() => setCreating(false)} />}
    </SectionPageView>
  );
}
