import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { GlobeIcon } from '@animateicons/react/lucide/globe-icon';
import { UsersIcon } from '@animateicons/react/lucide/users-icon';
import { membersPath, publicSharesPath } from '@/utils/paths';
import { usePermissions } from '@/hooks/usePermissions';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import { useProjectGroupOpen } from './hooks/useProjectGroupOpen';

// The Project group of a project's panel, folding under its label: its members and public links.
export default function SidebarProjectManage({ projectKey }: { projectKey: string }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const routeSub = useShellRoute().sub;
  const { can } = usePermissions();
  const fold = useProjectGroupOpen('project');
  const publicHref = publicSharesPath(ws, projectKey);

  return (
    <SidebarFoldingGroup label={t('project')} className="py-0" {...fold}>
      {can('members_manage', 'read') && (
        <SidebarNavItem
          href={membersPath(ws, projectKey)}
          icon={UsersIcon}
          label={t('members')}
          active={routeSub === 'members'}
        />
      )}
      <SidebarNavItem
        href={publicHref}
        icon={GlobeIcon}
        label={t('public')}
        active={pathname === publicHref}
      />
    </SidebarFoldingGroup>
  );
}
