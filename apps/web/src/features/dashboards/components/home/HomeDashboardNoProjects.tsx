import { useTranslations } from 'next-intl';
import type { HomeDashboard } from '@/lib/api/endpoints/homeDashboards';
import { useProjectsQuery } from '@/services/projects.service';
import { sourceProjectIds } from '@/utils/projectSources';
import { EmptyState } from '@/components/common/page/EmptyState';

// A Home dashboard that shows no project. Its sources may hold none yet, such as a new team,
// which is not a missing permission.
export default function HomeDashboardNoProjects({ dashboard }: { dashboard: HomeDashboard }) {
  const t = useTranslations('dashboards.home');
  const projects = useProjectsQuery().data ?? [];
  const holdsProjects = sourceProjectIds(dashboard, projects).length > 0;
  return (
    <EmptyState
      title={t('noProjectsTitle')}
      description={t(holdsProjects ? 'noProjectsDescription' : 'noSourceProjectsDescription')}
    />
  );
}
