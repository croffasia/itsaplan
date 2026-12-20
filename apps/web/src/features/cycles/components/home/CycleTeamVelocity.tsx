'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeCyclesTabPath } from '@/utils/paths';
import CyclesVelocity from '../list/CyclesVelocity';

// One team's velocity under Home, over its team cycles, below a way back to every team and
// project. A team the workspace does not have leads back there.
export default function CycleTeamVelocity({ teamRef }: { teamRef: string }) {
  const t = useTranslations('cycles');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const { teams } = useHomeProjects();
  const team = teams?.find((one) => one.ref === teamRef);
  const back = homeCyclesTabPath(ws, 'velocity');
  const missing = teams != null && !team;

  useEffect(() => {
    if (missing) router.replace(back);
  }, [missing, router, back]);

  if (!team) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 px-(--page-x) pt-4 text-sm">
        <Link href={back} className="text-muted-foreground hover:text-foreground">
          {t('velocity.everyOwner')}
        </Link>
        <ChevronRight className="size-3.5 text-muted-foreground rtl:rotate-180" />
        <span dir="auto" className="truncate font-medium">
          {team.name}
        </span>
      </div>
      <CyclesVelocity source={{ teamId: team.id }} />
    </div>
  );
}
