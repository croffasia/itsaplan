import { useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { Inbox } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import { projectsWithInbox } from '@/utils/inboxNotification';
import { allProjectsInboxPath, allProjectsPath, type AllProjectsScope } from '@/utils/paths';
import { SidebarGroup, SidebarGroupContent, SidebarMenu } from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The sidebar of All projects: the sections that work across the projects of a team or
// a workspace.
export default function SidebarAllProjectsNav({ scope }: { scope: AllProjectsScope }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { scopeProjects } = useShell();
  const inboxIds = useMemo(
    () => projectsWithInbox(scopeProjects).map((project) => project.id),
    [scopeProjects],
  );
  const { data: inboxUnread } = useInboxUnread(allProjectsPath(scope), inboxIds);
  const inboxHref = allProjectsInboxPath(scope);

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {inboxIds.length > 0 && (
            <SidebarNavItem
              href={inboxHref}
              icon={Inbox}
              label={t('inbox')}
              active={pathname === inboxHref}
              disabled={false}
              badge={inboxUnread}
            />
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
