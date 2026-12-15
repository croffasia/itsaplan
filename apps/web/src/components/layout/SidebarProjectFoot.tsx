import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ServerIcon } from '@animateicons/react/lucide/server-icon';
import { SettingsIcon } from '@animateicons/react/lucide/settings-icon';
import { mcpServerPath } from '@/utils/paths';
import { useSettingsNavGroups } from '@/hooks/useSettingsNavGroups';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { SidebarMenu } from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The foot of a project's panel, below its scroll: the project's MCP server and its settings.
export default function SidebarProjectFoot({ projectKey }: { projectKey: string }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const settingsHref = useSettingsNavGroups(projectKey).firstHref;
  const mcpHref = mcpServerPath(ws, projectKey);

  return (
    <SidebarMenu>
      <SidebarNavItem
        href={mcpHref}
        icon={ServerIcon}
        label={t('mcpServer')}
        active={pathname === mcpHref}
      />
      {settingsHref && (
        <SidebarNavItem
          href={settingsHref}
          icon={SettingsIcon}
          label={t('projectSettings')}
          active={false}
        />
      )}
    </SidebarMenu>
  );
}
