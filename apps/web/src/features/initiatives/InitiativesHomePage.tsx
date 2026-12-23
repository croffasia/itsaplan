'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHomeScope } from '@/hooks/useHomeScope';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { InitiativeScope } from '@/lib/api/endpoints/initiatives';
import { useProjectsQuery } from '@/services/projects.service';
import { useInitiativeLeadTeams, type LeadTeam } from '@/hooks/useInitiativeLeadTeams';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';
import { homeInitiativesViewPath, type InitiativesView } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import HomeScopeFilter from '@/components/common/home-scope/HomeScopeFilter';
import InitiativeDialog from '@/components/common/overlay/InitiativeDialog';
import SectionPageView from '@/components/common/page/SectionPageView';
import InitiativesEmpty from './components/InitiativesEmpty';
import InitiativesList from './components/list/InitiativesList';
import { useInitiativesEmpty } from './hooks/useInitiativesEmpty';
import { rememberInitiativesView } from './utils/initiativesView';

// The initiatives of the workspace under its Home, narrowed by the list's teams and projects to
// those their teams lead and those holding their issues. A new initiative is led by the one team
// of the projects picked, else it is global when the person may create global ones, else it is
// led by the first team they create initiatives for. A workspace with no initiative has only the
// empty state.
export default function InitiativesHomePage({ view }: { view: InitiativesView }) {
  const t = useTranslations('initiatives');
  const tNav = useTranslations('nav');
  useDocumentTitle(tNav('initiatives'));
  const router = useRouter();
  const params = useSearchParams();
  const ws = useWorkspaceSlug();
  const { data: session } = useSession();
  const workspace = useCurrentWorkspace();
  const workspaceId = workspace?.id ?? null;
  const place = `workspace:${workspaceId ?? ''}`;
  const homeScope = useHomeScope(session?.user.id ?? '', 'initiatives');
  const leadTeams = useInitiativeLeadTeams(workspaceId, null);
  const { data: projects } = useProjectsQuery();
  const [creating, setCreating] = useState(false);

  const narrowed = pickedHomeScopeOptions(homeScope.options, homeScope.scope).length > 0;
  const scopeIds = homeScope.projectIds;
  let scope: InitiativeScope | null = null;
  if (workspaceId != null && homeScope.loaded) {
    scope = { kind: 'workspace', workspaceId, projectIds: narrowed ? (scopeIds ?? []) : null };
  }

  const { isPending, empty } = useInitiativesEmpty(
    workspaceId != null ? { kind: 'workspace', workspaceId, projectIds: null } : null,
  );

  const canCreate = leadTeams.global || leadTeams.teams.length > 0;
  const picked = leadTeams.teams.filter((team) =>
    (projects ?? []).some((p) => p.teamId === team.id && scopeIds?.includes(p.id)),
  );
  let initial: LeadTeam | null = leadTeams.teams[0] ?? null;
  if (narrowed && picked.length === 1) initial = picked[0];
  else if (leadTeams.global) initial = null;

  const changeView = (next: InitiativesView) => {
    if (workspaceId != null) rememberInitiativesView(place, next);
    const search = params.toString();
    router.push(`${homeInitiativesViewPath(ws, next)}${search ? `?${search}` : ''}`);
  };

  return (
    <SectionPageView
      title={t('title')}
      description={t('workspaceSubtitle', { workspace: workspace?.name ?? '' })}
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
          workspaceId={workspaceId}
          home
          place={place}
          view={view}
          onView={changeView}
          tools={<HomeScopeFilter state={homeScope} />}
          toolbarHidden={isPending}
        />
      )}

      {creating && canCreate && (
        <InitiativeDialog
          projectKey={null}
          home={{ team: initial }}
          onClose={() => setCreating(false)}
        />
      )}
    </SectionPageView>
  );
}
