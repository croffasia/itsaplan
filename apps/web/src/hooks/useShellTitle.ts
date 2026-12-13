import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { View } from '@/lib/api/endpoints/views';
import { AI_AGENTS_SECTION } from '@/utils/settingsSections';
import type { ShellRoute } from '@/hooks/useShellRoute';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { useProjectSections } from '@/hooks/useSettingsNavGroups';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';

const SECTION_LABELS = {
  inbox: 'inbox',
  dashboards: 'dashboards',
  initiatives: 'initiatives',
  cycles: 'cycles',
  docs: 'documents',
  notes: 'notes',
  members: 'members',
  public: 'public',
  mcp: 'mcpServer',
} as const;

// The tab title of a project route: the project and the section the route opens. A
// detail page names its entity over it, so this is also what the tab shows while that
// entity loads or when it cannot be read.
export function useShellTitle(
  route: ShellRoute,
  projectName: string,
  views: View[],
  project: ProjectDetail | null,
) {
  const t = useTranslations('nav');
  const tScreens = useTranslations('meta.screens');
  const sectionText = useSettingsSectionText();
  const sections = useProjectSections(project);
  const known = (slug: string | null): slug is string => sections.some((s) => s.slug === slug);

  function sectionParts(): string[] {
    const { sub, section, aiTeamSection } = route;
    if (sub === 'settings')
      return [tScreens('settings'), ...(known(section) ? [sectionText(section).label] : [])];
    if (sub === 'agents') {
      if (!aiTeamSection) return [sectionText(AI_AGENTS_SECTION.slug).label];
      return [known(aiTeamSection) ? sectionText(aiTeamSection).label : t('aiTeam')];
    }
    if (sub === 'view') {
      const view = views.find((v) => v.id === route.activeViewId);
      return view ? [view.name] : [];
    }
    if (sub && sections.some((s) => s.group === 'work' && s.slug === sub))
      return [sectionText(sub).label];
    if (sub && sub in SECTION_LABELS)
      return [t(SECTION_LABELS[sub as keyof typeof SECTION_LABELS])];
    return [];
  }

  // A home page belongs to no project and names itself.
  useDocumentTitle(route.home ? null : titlePath(projectName, ...sectionParts()), 'section');
}
