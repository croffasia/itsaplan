'use client';

import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useShell } from '@/context/shellContext';
import { settingsSection } from '@/utils/settingsSections';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import SectionPageView from '@/components/common/page/SectionPageView';
import RequirePermission from '@/components/common/permissions/RequirePermission';
import { SettingsResourceProvider } from './context/settingsPermission';
import SettingsGeneral from './components/general/SettingsGeneral';
import SettingsFeatures from './components/general/SettingsFeatures';
import { useFeatureToggles } from './hooks/useFeatureToggles';

const section = settingsSection('general');

// The General settings page (/:team/:projectKey/settings/general): the project name and
// description, with the key read-only, and its optional sections. Each field saves itself.
export default function SettingsGeneralPage() {
  const { project } = useShell();
  if (!project) return null;
  return <GeneralPage project={project} />;
}

function GeneralPage({ project }: { project: ProjectDetail }) {
  const sectionText = useSettingsSectionText()(section.slug);
  const features = useFeatureToggles(project);
  return (
    <SectionPageView
      title={sectionText.label}
      description={sectionText.description}
      docs="projects#general"
    >
      <SettingsResourceProvider resource={section.resource}>
        <RequirePermission resource={section.resource} action="read">
          <div className="space-y-10">
            <SettingsGeneral project={project} />
            <SettingsFeatures form={features} />
          </div>
        </RequirePermission>
      </SettingsResourceProvider>
    </SectionPageView>
  );
}
