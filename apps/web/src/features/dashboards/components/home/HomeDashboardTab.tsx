import { useState } from 'react';
import { LayoutDashboard, MoreHorizontal, Settings2, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { HomeDashboard } from '@/lib/api/endpoints/homeDashboards';
import { useDeleteHomeDashboard } from '@/services/homeDashboards.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import ViewTabChrome from '@/components/layout/ViewTabChrome';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { emphasis } from '@/utils/emphasis';
import HomeDashboardDialog from './HomeDashboardDialog';

// A Home dashboard's tab. When active it shows a "…" menu to whoever may change it. Once the
// dashboard on screen is deleted, its page goes to the next one.
export default function HomeDashboardTab({
  dashboard,
  active,
  canManage,
  onSelect,
}: {
  dashboard: HomeDashboard;
  active: boolean;
  canManage: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations('dashboards');
  const [dialog, setDialog] = useState<'settings' | 'delete' | null>(null);
  const deleteDashboard = useDeleteHomeDashboard();

  return (
    <ViewTabChrome active={active} own={dashboard.isPrivate}>
      <button type="button" onClick={onSelect} className="flex items-center gap-1.5 px-2 py-1">
        <LayoutDashboard className="size-3.5" />
        <span dir="auto">{dashboard.name}</span>
      </button>
      {active && canManage && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title={t('options')}
              className="me-1.5 rounded p-0.5 hover:bg-accent-foreground/10"
            >
              <MoreHorizontal className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={() => setDialog('settings')}>
              <Settings2 /> {t('home.settings')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDialog('delete')}>
              <Trash /> {t('home.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {dialog === 'settings' && (
        <HomeDashboardDialog dashboard={dashboard} onClose={() => setDialog(null)} />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t('home.delete')}
          confirmLabel={t('home.delete')}
          onConfirm={async () => {
            await deleteDashboard.mutateAsync(dashboard.id);
            toast.success(t('home.deleted'));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        >
          <p className="text-sm text-muted-foreground">
            {t.rich('home.deleteText', { name: dashboard.name, ...emphasis })}
          </p>
        </ConfirmDialog>
      )}
    </ViewTabChrome>
  );
}
