'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useCyclePermissionsQuery } from '@/services/cycles.service';
import { Button } from '@/components/ui/button';
import SectionPageView from '@/components/common/page/SectionPageView';
import { cyclesTabPath, homeCyclesPath, type ProjectCyclesTab } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import CyclesList from './components/list/CyclesList';
import CyclesViewTabs from './components/list/CyclesViewTabs';
import CyclesVelocity from './components/list/CyclesVelocity';
import CycleFormDialog from './components/CycleFormDialog';

const TABS: ProjectCyclesTab[] = ['cycles', 'velocity'];

// A project's cycles on two tabs, each a route: the cycles by status and the velocity of the
// finished ones. When its team plans in team cycles they are listed here and created under
// Home, so the project creates none.
export default function CyclesPage({ tab }: { tab: ProjectCyclesTab }) {
  const t = useTranslations('cycles');
  const { project } = useShell();
  const { data: permissions } = useCyclePermissionsQuery(useCurrentWorkspace()?.id ?? null);
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const [creating, setCreating] = useState(false);

  if (!project) return null;

  const projectKey = project.project.ref;
  const source = { projectKey };
  const teamCycles = project.project.teamCycles;
  const canCreate = !teamCycles && !!permissions?.createProjects.includes(project.project.id);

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
      actions={
        canCreate && (
          <Button size="sm" className="h-8 gap-1.5" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            {t('newCycle')}
          </Button>
        )
      }
      wide
      fill
    >
      <CyclesViewTabs
        tabs={TABS}
        tab={tab}
        onSelect={(next) => router.push(cyclesTabPath(ws, projectKey, next))}
      />
      <div className="-mx-(--page-x) flex min-h-0 flex-1 flex-col">
        {tab === 'cycles' && (
          <CyclesList source={source} onCreate={canCreate ? () => setCreating(true) : undefined} />
        )}
        {tab === 'velocity' && <CyclesVelocity source={source} />}
      </div>

      {creating && <CycleFormDialog source={source} onClose={() => setCreating(false)} />}
    </SectionPageView>
  );
}
