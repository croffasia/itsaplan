'use client';

import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useShell } from '@/context/shellContext';
import { settingsSection } from '@/utils/settingsSections';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { useTranslations } from 'next-intl';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { usePermissions } from '@/hooks/usePermissions';
import SectionPageView from '@/components/common/page/SectionPageView';
import RequirePermission from '@/components/common/permissions/RequirePermission';
import { SettingsResourceProvider } from './context/settingsPermission';
import SettingsSubtaskAutomation from './components/configuration/SettingsSubtaskAutomation';
import SettingsEstimates from './components/configuration/SettingsEstimates';
import SettingsChecklists from './components/configuration/SettingsChecklists';
import SettingsAutoArchive from './components/configuration/SettingsAutoArchive';
import { useAutoArchiveForm } from './hooks/useAutoArchiveForm';
import { useEstimatesForm } from './hooks/useEstimatesForm';
import { useChecklistSettingsForm } from './hooks/useChecklistSettingsForm';
import { useSubtaskAutomationForm } from './hooks/useSubtaskAutomationForm';

const section = settingsSection('configuration');

// The Configuration settings page (/:team/:projectKey/settings/configuration).
// Holds the subtask automations, the estimate kinds, the checklist rule and the
// auto-archive thresholds. Each control saves itself.
export default function SettingsConfigurationPage() {
  const { project } = useShell();
  if (!project) return null;
  return <ConfigurationPage project={project} />;
}

function ConfigurationPage({ project }: { project: ProjectDetail }) {
  const t = useTranslations('settings.configuration');
  const sectionText = useSettingsSectionText()(section.slug);
  const { can } = usePermissions();
  const features = useProjectFeatures();
  const subtasks = useSubtaskAutomationForm(project.project.ref);
  const estimates = useEstimatesForm(project.project);
  const checklists = useChecklistSettingsForm(project.project);
  const archive = useAutoArchiveForm(project.project.ref);

  return (
    <SectionPageView
      title={sectionText.label}
      description={sectionText.description}
      docs="configuration"
    >
      <SettingsResourceProvider resource={section.resource}>
        <RequirePermission resource={section.resource} action="read">
          <div className="space-y-10">
            {!can(section.resource, 'edit') && (
              <p className="text-sm text-muted-foreground">{t('readOnly')}</p>
            )}
            {features.subtasks && <SettingsSubtaskAutomation form={subtasks} />}
            <SettingsEstimates form={estimates} />
            {features.checklists && <SettingsChecklists form={checklists} />}
            <SettingsAutoArchive form={archive} />
          </div>
        </RequirePermission>
      </SettingsResourceProvider>
    </SectionPageView>
  );
}
