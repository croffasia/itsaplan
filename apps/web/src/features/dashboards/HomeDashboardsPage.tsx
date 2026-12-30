'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { homeDashboardPath } from '@/utils/paths';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import HomeDashboardDialog from './components/home/HomeDashboardDialog';
import HomeDashboardsEmptyArt from './components/home/HomeDashboardsEmptyArt';
import { useHomeDashboards } from './hooks/useHomeDashboards';

// Home › Dashboards of the current workspace. Opens the first one; with none it offers to
// create one.
export default function HomeDashboardsPage() {
  const t = useTranslations('dashboards');
  const tNav = useTranslations('nav');
  const router = useRouter();
  const { workspace, dashboards } = useHomeDashboards();
  const [creating, setCreating] = useState(false);
  const first = dashboards?.[0];
  useDocumentTitle(tNav('dashboards'));

  useEffect(() => {
    if (first && workspace) router.replace(homeDashboardPath(workspace.slug, first.id));
  }, [first, workspace, router]);

  if (!workspace || !dashboards || first) return null;

  return (
    <div className="flex flex-1 flex-col">
      <EmptyState
        art={<HomeDashboardsEmptyArt />}
        title={t('home.emptyTitle')}
        description={t('home.emptyDescription')}
        docs="dashboards"
      >
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus />
          {t('newDashboard')}
        </Button>
      </EmptyState>
      {creating && <HomeDashboardDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
