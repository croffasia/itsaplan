import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { homeDashboardPath } from '@/utils/paths';
import { canManageSources } from '@/utils/projectSources';
import { useHomeDashboards } from '../../hooks/useHomeDashboards';
import HomeDashboardDialog from './HomeDashboardDialog';
import HomeDashboardTab from './HomeDashboardTab';

// The tab row of Home › Dashboards: the dashboards of the current workspace.
export default function HomeDashboardTabs({
  activeId,
  actions,
}: {
  activeId: number;
  actions?: ReactNode;
}) {
  const t = useTranslations('dashboards');
  const router = useRouter();
  const { workspace, dashboards } = useHomeDashboards();
  const workspaces = useWorkspacesQuery().data ?? [];
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex items-center gap-1 border-b border-divider px-2 py-1.5 sm:px-3">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {dashboards?.map((dashboard) => (
          <HomeDashboardTab
            key={dashboard.id}
            dashboard={dashboard}
            active={dashboard.id === activeId}
            canManage={canManageSources(dashboard, workspaces)}
            onSelect={() =>
              workspace && router.push(homeDashboardPath(workspace.slug, dashboard.id))
            }
          />
        ))}
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Plus className="size-3.5" />
          {t('newDashboard')}
        </button>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 ps-2">{actions}</div>}
      {creating && <HomeDashboardDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
