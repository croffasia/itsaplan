'use client';

import { usePathname } from 'next/navigation';
import { ArrowLeft, Plug, Shield } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { godPath } from '@/utils/paths';
import { stillMenuIcon } from '@/lib/menuIcon';
import { GOD_SECTIONS } from '@/utils/godSections';
import { useGodSectionOn } from '@/hooks/useGodSectionOn';
import { useGodSectionText } from '@/hooks/useSectionLabels';
import { useSidebarSide } from '@/hooks/useSidebarSide';
import { useSession } from '@/lib/auth-client';
import { useInstanceProblemsQuery } from '@/services/instanceProblems.service';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
} from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarNavSubmenu from '@/components/layout/SidebarNavSubmenu';
import SidebarBrandFooter from '@/components/brand/SidebarBrandFooter';

// The sidebar in god mode. It mirrors the project settings sidebar — a list of
// sections plus a way back, with the integration sections folded into one item —
// but the header shows a static "God mode" badge: nothing here is scoped to a project.
export default function GodSidebar() {
  const t = useTranslations('nav');
  const god = useGodSectionText();
  const pathname = usePathname();
  const side = useSidebarSide();
  const sectionOn = useGodSectionOn();
  const sections = sectionOn ? GOD_SECTIONS.filter((s) => sectionOn(s.slug)) : [];
  const groups = [...new Set(sections.map((s) => s.group))];
  // GodShell renders this sidebar for everyone who opens /god, and the list is the owner's.
  const isGod = useSession().data?.user.role === 'god';
  const problems = useInstanceProblemsQuery(isGod && sectionOn?.('problems') === true).data;

  return (
    <Sidebar collapsible="icon" side={side} className="border-divider">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="cursor-default hover:bg-transparent" asChild>
              <div>
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <Shield className="size-4" />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-semibold">{t('godMode')}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {t('instanceSettings')}
                  </span>
                </div>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarNavItem
                href="/"
                icon={stillMenuIcon(ArrowLeft)}
                label={t('backToApp')}
                active={false}
              />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {groups.map((group) => {
          const inGroup = sections.filter((s) => s.group === group);
          const integrations = inGroup
            .filter((s) => s.integration)
            .map((section) => ({
              key: section.slug,
              href: godPath(section.slug),
              icon: section.icon,
              label: god.section(section.slug).label,
              active: pathname === godPath(section.slug),
            }));
          return (
            <SidebarGroup key={group}>
              <SidebarGroupLabel>{god.group(group)}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {inGroup
                    .filter((s) => !s.integration)
                    .map((section) => (
                      <SidebarNavItem
                        key={section.slug}
                        href={godPath(section.slug)}
                        icon={stillMenuIcon(section.icon)}
                        label={god.section(section.slug).label}
                        active={pathname === godPath(section.slug)}
                        badge={section.slug === 'problems' ? problems?.length : undefined}
                      />
                    ))}
                  {integrations.length > 0 && (
                    <SidebarNavSubmenu
                      icon={stillMenuIcon(Plug)}
                      label={t('integrations')}
                      items={integrations}
                    />
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      <SidebarFooter>
        <SidebarSeparator />
        <SidebarBrandFooter />
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
