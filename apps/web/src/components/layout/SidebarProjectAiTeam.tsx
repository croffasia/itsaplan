import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BotIcon } from '@animateicons/react/lucide/bot-icon';
import { stillMenuIcon } from '@/lib/menuIcon';
import { aiAgentsPath, aiTeamPath } from '@/utils/paths';
import { AI_AGENTS_SECTION, aiTeamEntries, type AiTeamEntry } from '@/utils/settingsSections';
import { useAiTeamSections } from '@/hooks/useSettingsNavGroups';
import { usePermissions } from '@/hooks/usePermissions';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarNavSubmenu from '@/components/layout/SidebarNavSubmenu';
import { useProjectGroupOpen } from './hooks/useProjectGroupOpen';

// The AI Team group of a project's panel, folding under its label: the project's agents, then the
// AI Team sections the viewer may open, by each one's view action. Nothing when none of them is.
export default function SidebarProjectAiTeam({ projectKey }: { projectKey: string }) {
  const t = useTranslations('nav');
  const sectionText = useSettingsSectionText();
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const { aiTeamSection } = useShellRoute();
  const { can } = usePermissions();
  const sections = useAiTeamSections().filter((s) => can(s.resource, s.viewAction ?? 'read'));
  const showAgents = can(AI_AGENTS_SECTION.resource, 'read');
  const fold = useProjectGroupOpen('ai-team');
  if (sections.length === 0 && !showAgents) return null;

  const agentsHref = aiAgentsPath(ws, projectKey);
  const entryItem = (entry: AiTeamEntry) =>
    'section' in entry ? (
      <SidebarNavItem
        key={entry.section.slug}
        href={aiTeamPath(ws, projectKey, entry.section.slug)}
        icon={stillMenuIcon(entry.section.icon)}
        label={sectionText(entry.section.slug).label}
        active={aiTeamSection === entry.section.slug}
      />
    ) : (
      <SidebarNavSubmenu
        key={`menu:${entry.menu}`}
        icon={stillMenuIcon(entry.sections[0]!.icon)}
        label={sectionText(entry.menu).label}
        items={entry.sections.map((s) => ({
          key: s.slug,
          href: aiTeamPath(ws, projectKey, s.slug),
          icon: s.icon,
          label: sectionText(s.slug).label,
          active: aiTeamSection === s.slug,
        }))}
      />
    );

  return (
    <SidebarFoldingGroup label={t('aiTeam')} className="py-0" {...fold}>
      {showAgents && (
        <SidebarNavItem
          href={agentsHref}
          icon={BotIcon}
          label={sectionText(AI_AGENTS_SECTION.slug).label}
          active={pathname === agentsHref}
        />
      )}
      {aiTeamEntries(sections).map(entryItem)}
    </SidebarFoldingGroup>
  );
}
