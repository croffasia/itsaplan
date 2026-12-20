'use client';

import { useEffect } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { notFound, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import SectionPageView from '@/components/common/page/SectionPageView';
import { useShell } from '@/context/shellContext';
import { usePermissions } from '@/hooks/usePermissions';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { useProjectSections } from '@/hooks/useSettingsNavGroups';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { aiTeamPath, settingsPath, workSectionPath } from '@/utils/paths';
import { formerSectionHref, ROUTED_GROUPS } from '@/utils/settingsSections';

const SECTION_PATH = { settings: settingsPath, 'ai-team': aiTeamPath, work: workSectionPath };

// A project section without a route of its own: one the hosted build adds, at
// /settings/:section, in the AI Team group at /agents/:section, or in the 'work' group at
// /:section, and below it when the section has `subpages`. Its sections can depend on queries of
// their own, so a link straight to one waits for those to load before it calls the section
// unknown. A link to a slug a section had before (`formerly`) goes on to that section. A link to a
// section the person may not read, which the menus leave out, shows its page with a notice, as
// the core's sections do.
export default function SettingsExtraSectionPage({
  slug,
  group = 'settings',
  deeper = false,
}: {
  slug: string;
  group?: 'settings' | 'ai-team' | 'work';
  deeper?: boolean;
}) {
  const tCommon = useTranslations('common');
  const sectionText = useSettingsSectionText();
  const router = useRouter();
  const linkQuery = useSearchParams();
  const ws = useWorkspaceSlug();
  const { project } = useShell();
  const { can } = usePermissions();
  const sections = useProjectSections().filter((entry) =>
    group === 'settings' ? !ROUTED_GROUPS.includes(entry.group) : entry.group === group,
  );
  const section = sections.find((entry) => entry.slug === slug);
  const moved =
    section || deeper || !project
      ? null
      : formerSectionHref(sections, slug, linkQuery, (to) =>
          SECTION_PATH[group](ws, project.project.ref, to),
        );
  useEffect(() => {
    if (moved) router.replace(moved);
  }, [moved, router]);
  const Component = section?.Component;
  const loading = useIsFetching() > 0;
  if (!section || !Component || (deeper && !section.subpages)) {
    if (!project || loading || moved) return null;
    notFound();
  }
  if (!can(section.resource, section.viewAction ?? 'read')) {
    const text = sectionText(section.slug);
    return (
      <SectionPageView title={text.label} description={text.description}>
        <p className="text-sm text-muted-foreground">{tCommon('noSectionAccess')}</p>
      </SectionPageView>
    );
  }
  return <Component />;
}
