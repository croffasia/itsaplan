'use client';

import { useShell } from '@/context/shellContext';
import { settingsSection } from '@/utils/settingsSections';
import { SettingsResourceProvider } from './context/settingsPermission';
import SettingsSchedules from './components/schedules/SettingsSchedules';

const section = settingsSection('schedules');

// The Schedules page (/:team/:projectKey/agents/schedules), listed in the main
// sidebar's AI Team group.
export default function SettingsSchedulesPage() {
  const { project } = useShell();
  if (!project) return null;
  return (
    <SettingsResourceProvider resource={section.resource}>
      <SettingsSchedules project={project} />
    </SettingsResourceProvider>
  );
}
