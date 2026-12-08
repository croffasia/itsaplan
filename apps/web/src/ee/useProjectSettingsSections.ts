'use client';

import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { SettingsSection } from '@/utils/settingsSections';
import { useProjectSettingsSections as useCoreProjectSettingsSections } from '@/ce';
import proEdition from './proEdition';
import WorkflowsPage from './workflows/WorkflowsPage';

const EDITION_PAGES: Record<string, SettingsSection['Component']> = {
  workflows: WorkflowsPage,
};

// The core's list, with the edition's pages in place of the previews of them.
export default function useProjectSettingsSections(
  project: ProjectDetail | null,
  core: SettingsSection[],
): SettingsSection[] {
  const sections = useCoreProjectSettingsSections(project, core);
  if (!proEdition) return sections;
  return sections.map((section) => {
    const Component = EDITION_PAGES[section.slug];
    // A workflow opens at /agents/workflows/:id.
    return Component ? { ...section, Component, subpages: true } : section;
  });
}
