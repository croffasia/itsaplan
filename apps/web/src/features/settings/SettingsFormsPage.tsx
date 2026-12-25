'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import SettingsFormsCreateMenu, {
  type ChannelType,
} from './components/forms/SettingsFormsCreateMenu';
import SettingsFormsLockedDialog from './components/forms/SettingsFormsLockedDialog';
import SettingsFormsTable from './components/forms/SettingsFormsTable';

// The channels the project takes requests by (/:team/:projectKey/settings/forms). A self-hosted
// instance has the one of the agents; adding another shows what the paid plans have there.
export default function SettingsFormsPage() {
  const t = useTranslations('sections.channels');
  const text = useSettingsSectionText()('forms');
  const { project } = useShell();
  const [locked, setLocked] = useState<ChannelType>();
  if (!project) return null;
  return (
    <SectionPageView
      title={text.label}
      description={text.description}
      toolbar={<PageToolbar create={<SettingsFormsCreateMenu onCreate={setLocked} />} />}
      wide
    >
      <SettingsFormsTable teamRef={project.project.teamRef} agentsHint={t('agentsHint')} />
      {locked && (
        <SettingsFormsLockedDialog
          type={locked}
          projectName={project.project.name}
          onClose={() => setLocked(undefined)}
        />
      )}
    </SectionPageView>
  );
}
