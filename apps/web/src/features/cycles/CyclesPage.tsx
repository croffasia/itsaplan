'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useCyclePermissionsQuery } from '@/services/cycles.service';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import { cyclesTabPath, homeCyclesPath, type ProjectCyclesTab } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import CyclesEmpty from './components/CyclesEmpty';
import CyclesList from './components/list/CyclesList';
import CyclesViewTabs from './components/list/CyclesViewTabs';
import CyclesVelocity from './components/list/CyclesVelocity';
import CycleSettingsButton from './components/CycleSettingsButton';
import CycleFormDialog from './components/CycleFormDialog';
import { useCycleGroups } from './hooks/useCycleGroups';

const TABS: ProjectCyclesTab[] = ['cycles', 'velocity'];

// A project's cycles on two tabs, each a route: the cycles by status and the velocity of the
// finished ones. A project with no cycle has only the empty state. When its team plans in team
// cycles they are listed here and created under Home, so the project creates none.
export default function CyclesPage({ tab }: { tab: ProjectCyclesTab }) {
  const t = useTranslations('cycles');
  const { project } = useShell();
  const { data: permissions } = useCyclePermissionsQuery(useCurrentWorkspace()?.id ?? null);
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const [creating, setCreating] = useState(false);
  const source = project ? { projectKey: project.project.ref } : null;
  const { isPending, empty } = useCycleGroups(source);

  if (!project || !source) return null;

  const { projectKey } = source;
  const teamCycles = project.project.teamCycles;
  const canCreate = !teamCycles && !!permissions?.createProjects.includes(project.project.id);

  const canEdit = !teamCycles && !!permissions?.editProjects.includes(project.project.id);

  return (
    <SectionPageView
      title={t('title')}
      description={
        teamCycles
          ? t.rich('teamMode', {
              link: (chunks) => (
                <Link href={homeCyclesPath(ws)} className="text-foreground hover:underline">
                  {chunks}
                </Link>
              ),
            })
          : t('projectSubtitle', { project: project.project.name })
      }
      toolbar={
        <PageToolbar
          hidden={isPending}
          more={
            canEdit && (
              <CycleSettingsButton
                key={projectKey}
                projectKey={projectKey}
                columns={project.columns}
              />
            )
          }
          create={
            canCreate &&
            !empty && <PageCreateButton label={t('newCycle')} onClick={() => setCreating(true)} />
          }
        />
      }
      wide
      fill
    >
      {empty ? (
        <CyclesEmpty onCreate={canCreate ? () => setCreating(true) : undefined} />
      ) : (
        <>
          <CyclesViewTabs
            tabs={TABS}
            tab={tab}
            onSelect={(next) => router.push(cyclesTabPath(ws, projectKey, next))}
            hidden={isPending}
          />
          <div className="-mx-(--page-x) flex min-h-0 flex-1 flex-col">
            {tab === 'cycles' && <CyclesList source={source} />}
            {tab === 'velocity' && <CyclesVelocity source={source} />}
          </div>
        </>
      )}

      {creating && <CycleFormDialog source={source} onClose={() => setCreating(false)} />}
    </SectionPageView>
  );
}
