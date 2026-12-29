import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { projectPath } from '@/utils/paths';
import { stillMenuIcon } from '@/lib/menuIcon';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useSettingsNavGroups } from '@/hooks/useSettingsNavGroups';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The project settings sidebar body: a "Back to project" link, quiet like the one to all
// projects, then the settings groups (Project, Workflow, Automation) as flat lists under their
// labels — every item reachable directly, no collapsing.
export default function SidebarSettingsNav({ projectKey }: { projectKey: string }) {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const { groups } = useSettingsNavGroups(projectKey);

  return (
    <>
      <SidebarGroup className="pb-0">
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                tooltip={t('backToProject')}
                className="h-7 text-xs text-subtle-foreground [&>svg]:size-3.5"
              >
                <Link href={projectPath(ws, projectKey)}>
                  <ArrowLeft />
                  <span>{t('backToProject')}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      {groups.map((group) => (
        <SidebarGroup key={group.key}>
          <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {group.items.map((item) => (
                <SidebarNavItem
                  key={item.key}
                  href={item.href}
                  icon={stillMenuIcon(item.icon)}
                  label={item.label}
                  active={item.active}
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}
