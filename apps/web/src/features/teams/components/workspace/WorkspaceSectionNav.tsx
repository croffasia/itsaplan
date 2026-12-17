'use client';

import { Bot, Settings } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { SectionNav, type SectionNavItem } from '@/components/common/page/SectionNav';
import { useWorkspaceSectionLinks } from '../../hooks/useWorkspaceSectionLinks';
import { isWorkspaceSettingsGroup } from '../../types/workspaceSection';

// The workspace's menu: the overview sections in their order, AI Team where its first
// section is, and Settings below a divider. AI Team and Settings open on their first
// section, and WorkspaceGroupRail lists all of theirs beside the menu.
export default function WorkspaceSectionNav({ workspace }: { workspace: WorkspaceSummary }) {
  const t = useTranslations('teams.workspace');
  const tNav = useTranslations('nav');
  const { sections, active } = useWorkspaceSectionLinks(workspace);
  useDocumentTitle(titlePath(workspace.name, active?.label));

  const firstAi = sections.find((section) => section.group === 'ai');
  const firstSetting = sections.find((section) => isWorkspaceSettingsGroup(section.group));
  const entries = sections.flatMap((section): SectionNavItem[] => {
    if (section.group === 'overview') return [section];
    if (section !== firstAi) return [];
    return [{ id: 'ai', label: tNav('aiTeam'), icon: Bot, href: section.href, chevron: true }];
  });
  let activeId: string | null = null;
  if (active?.group === 'overview') activeId = active.id;
  else if (active?.group === 'ai') activeId = 'ai';
  else if (active) activeId = 'settings';

  return (
    <div className="space-y-2">
      <SectionNav sections={entries} activeId={activeId} label={workspace.name} />
      {firstSetting && (
        <>
          <div className="mx-2 h-px bg-border" />
          <SectionNav
            sections={[
              {
                id: 'settings',
                label: t('settingsGroup'),
                icon: Settings,
                href: firstSetting.href,
                chevron: true,
              },
            ]}
            activeId={activeId}
            label={t('settingsGroup')}
          />
        </>
      )}
    </div>
  );
}
