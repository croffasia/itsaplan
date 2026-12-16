'use client';

import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useShell } from '@/context/shellContext';
import { settingsSection } from '@/utils/settingsSections';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { Button } from '@/components/ui/button';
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
// auto-archive thresholds; the Save in the page header writes all of them.
export default function SettingsConfigurationPage() {
  const { project } = useShell();
  if (!project) return null;
  return <ConfigurationPage project={project} />;
}

function ConfigurationPage({ project }: { project: ProjectDetail }) {
  const t = useTranslations('settings.configuration');
  const tCommon = useTranslations('common');
  const sectionText = useSettingsSectionText()(section.slug);
  const { can } = usePermissions();
  const features = useProjectFeatures();
  const subtasks = useSubtaskAutomationForm(project.project.ref);
  const estimates = useEstimatesForm(project.project);
  const checklists = useChecklistSettingsForm(project.project);
  const archive = useAutoArchiveForm(project.project.ref);
  const saving = subtasks.saving || estimates.saving || checklists.saving || archive.saving;
  const loaded = subtasks.loaded && archive.loaded;

  async function save() {
    await subtasks.save();
    await estimates.save();
    await checklists.save();
    await archive.save();
    toast.success(t('saved'));
  }

  return (
    <SectionPageView
      title={sectionText.label}
      description={sectionText.description}
      actions={
        can(section.resource, 'edit') ? (
          <Button size="sm" onClick={() => void save()} disabled={saving || !loaded}>
            {tCommon('save')}
          </Button>
        ) : undefined
      }
    >
      <SettingsResourceProvider resource={section.resource}>
        <RequirePermission resource={section.resource} action="read">
          <div className="space-y-10">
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
