import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { HomeDashboard } from '@/lib/api/endpoints/homeDashboards';
import { useCreateHomeDashboard, useUpdateHomeDashboard } from '@/services/homeDashboards.service';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDashboardPath } from '@/utils/paths';
import ProjectSourcesDialog, {
  type ProjectSourcesInput,
} from '@/components/common/project-sources/ProjectSourcesDialog';
import { useDefaultLayout } from '../../hooks/useDefaultLayout';

// Creates a Home dashboard in the current workspace, or changes the name, the teams and
// projects and who sees `dashboard`.
export default function HomeDashboardDialog({
  dashboard,
  onClose,
}: {
  dashboard?: HomeDashboard;
  onClose: () => void;
}) {
  const t = useTranslations('dashboards');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const layout = useDefaultLayout();
  const createDashboard = useCreateHomeDashboard();
  const updateDashboard = useUpdateHomeDashboard();

  async function save(input: ProjectSourcesInput) {
    if (dashboard) {
      await updateDashboard.mutateAsync({ id: dashboard.id, patch: input });
      toast.success(t('home.saved'));
    } else {
      const created = await createDashboard.mutateAsync({ ...input, layout });
      toast.success(t('home.created'));
      router.push(homeDashboardPath(ws, created.id));
    }
    onClose();
  }

  return (
    <ProjectSourcesDialog
      title={dashboard ? t('home.settings') : t('newDashboard')}
      submitLabel={dashboard ? tCommon('save') : t('home.create')}
      namePlaceholder={t('home.namePlaceholder')}
      item={dashboard}
      busy={createDashboard.isPending || updateDashboard.isPending}
      onSubmit={(input) => void save(input)}
      onClose={onClose}
    />
  );
}
