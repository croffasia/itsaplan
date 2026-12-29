'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import { useHomeScope } from '@/hooks/useHomeScope';
import { useRenamedTeamRedirect } from '@/hooks/useRenamedTeamRedirect';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeCyclesTabPath, type CyclesTab } from '@/utils/paths';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';
import { useCyclePermissionsQuery, type CyclesSource } from '@/services/cycles.service';
import HomeScopeFilter from '@/components/common/home-scope/HomeScopeFilter';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import CyclesEmpty from './components/CyclesEmpty';
import CyclesList from './components/list/CyclesList';
import CyclesTimeline from './components/home/CyclesTimeline';
import CyclesViewTabs from './components/list/CyclesViewTabs';
import CycleVelocityOverview from './components/home/CycleVelocityOverview';
import CycleTeamVelocity from './components/home/CycleTeamVelocity';
import CycleSettingsButton from './components/CycleSettingsButton';
import CycleFormDialog from './components/CycleFormDialog';
import { useCycleGroups } from './hooks/useCycleGroups';
import { cyclePlaces } from './utils/cyclePlaces';

const TABS: CyclesTab[] = ['cycles', 'timeline', 'velocity'];

// The cycles of the workspace under its Home: the team cycles of the teams that run them and
// the cycles of the projects whose teams do not, narrowed by the list's teams and projects,
// on the tabs a project has plus a timeline across them. The Velocity tab lists every team
// and project, and one team's velocity opens under it (`teamRef`). A workspace with no cycle
// has only the empty state; a list narrowed to none keeps the filter. A cycle created here is a
// cycle of a team that runs team cycles or of a project that runs its own.
export default function CyclesHomePage({ tab, teamRef }: { tab: CyclesTab; teamRef?: string }) {
  const t = useTranslations('cycles');
  const tNav = useTranslations('nav');
  useDocumentTitle(tNav('cycles'));
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const { data: session } = useSession();
  const workspace = useCurrentWorkspace();
  const workspaceId = workspace?.id ?? null;
  const place = `workspace:${workspaceId ?? ''}`;
  const homeScope = useHomeScope(session?.user.id ?? '', 'cycles');
  const { teams: workspaceTeams, projects } = useHomeProjects();
  const { data: permissions } = useCyclePermissionsQuery(workspaceId);
  const [creating, setCreating] = useState(false);

  const narrowed = pickedHomeScopeOptions(homeScope.options, homeScope.scope).length > 0;
  const source: CyclesSource | null =
    workspaceId != null && homeScope.loaded
      ? { workspaceId, projectIds: narrowed ? (homeScope.projectIds ?? []) : null }
      : null;
  const cycles = useCycleGroups(source);
  const empty = cycles.empty && !narrowed;
  const oneTeam = tab === 'velocity' && teamRef != null;
  useRenamedTeamRedirect(oneTeam ? teamRef : null);
  const places = permissions ? cyclePlaces(workspaceTeams ?? [], projects ?? [], permissions) : [];
  const create = places.length > 0 ? () => setCreating(true) : undefined;
  // A new cycle starts in what is on screen: the team whose velocity is open, or the first team
  // or project the list is narrowed to.
  const picked = homeScope.projectIds ?? [];
  const shown = places.filter((one) => {
    if (oneTeam) return one.kind === 'team' && one.ref === teamRef;
    if (!narrowed) return false;
    if (one.kind === 'project') return picked.includes(one.id);
    return (projects ?? []).some((p) => p.teamId === one.id && picked.includes(p.id));
  });
  const initialPlace = shown[0] ?? places[0];
  const settingsTeams = workspaceTeams?.filter(
    (team) =>
      permissions?.editTeams.includes(team.id) &&
      (team.role !== 'member' || workspace?.role != null) &&
      (oneTeam
        ? team.ref === teamRef
        : !narrowed || projects?.some((p) => p.teamId === team.id && picked.includes(p.id))),
  );

  return (
    <SectionPageView
      title={t('title')}
      description={t('homeSubtitle', { workspace: workspace?.name ?? '' })}
      toolbar={
        <PageToolbar
          create={!empty && create && <PageCreateButton label={t('newCycle')} onClick={create} />}
          hidden={cycles.isPending}
          more={
            workspaceId != null &&
            !!settingsTeams?.length && (
              <CycleSettingsButton
                key={workspaceId}
                workspaceId={workspaceId}
                teams={settingsTeams}
              />
            )
          }
        >
          {!empty && !oneTeam && <HomeScopeFilter state={homeScope} />}
        </PageToolbar>
      }
      wide
      fill
    >
      {empty ? (
        <CyclesEmpty onCreate={create} />
      ) : (
        <>
          <CyclesViewTabs
            tabs={TABS}
            tab={tab}
            onSelect={(next) => router.push(homeCyclesTabPath(ws, next))}
            hidden={cycles.isPending}
          />
          <div className="-mx-(--page-x) flex min-h-0 flex-1 flex-col">
            {source && tab === 'cycles' && <CyclesList source={source} />}
            {source && tab === 'timeline' && <CyclesTimeline source={source} place={place} />}
            {source && tab === 'velocity' && !oneTeam && <CycleVelocityOverview source={source} />}
            {oneTeam && <CycleTeamVelocity teamRef={teamRef} />}
          </div>
        </>
      )}

      {creating && initialPlace && source && (
        <CycleFormDialog
          source={source}
          home={{ places, initial: initialPlace }}
          onClose={() => setCreating(false)}
        />
      )}
    </SectionPageView>
  );
}
