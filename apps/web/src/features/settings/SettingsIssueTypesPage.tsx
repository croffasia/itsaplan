'use client';

import { useState } from 'react';
import { useShell } from '@/context/shellContext';
import { settingsSection } from '@/utils/settingsSections';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import SectionPageView from '@/components/common/page/SectionPageView';
import RequirePermission from '@/components/common/permissions/RequirePermission';
import { SettingsResourceProvider } from './context/settingsPermission';
import IssueTypesToolbar from './components/issue-types/IssueTypesToolbar';
import SettingsIssueTypes from './components/issue-types/SettingsIssueTypes';

const section = settingsSection('issue-types');

// The Issue types settings page (/:team/:projectKey/settings/issue-types).
export default function SettingsIssueTypesPage() {
  const sectionText = useSettingsSectionText()(section.slug);
  const { project } = useShell();
  // The add form is inline in the list; the header button opens it via this flag.
  const [adding, setAdding] = useState(false);
  if (!project) return null;
  return (
    <SectionPageView
      title={sectionText.label}
      description={sectionText.description}
      docs="types-and-fields#issue-types"
      toolbar={
        <IssueTypesToolbar
          projectKey={project.project.ref}
          resource={section.resource}
          types={project.issueTypes}
          onAdd={() => setAdding(true)}
        />
      }
      wide
    >
      <SettingsResourceProvider resource={section.resource}>
        <RequirePermission resource={section.resource} action="read">
          <SettingsIssueTypes project={project} adding={adding} onAddingChange={setAdding} />
        </RequirePermission>
      </SettingsResourceProvider>
    </SectionPageView>
  );
}
