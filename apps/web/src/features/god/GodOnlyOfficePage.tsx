'use client';

import GodSettingsGate from './components/GodSettingsGate';
import GodOnlyOfficeForm from './components/GodOnlyOfficeForm';
import { useInstanceOnlyOfficeSettingsQuery } from './services/god.service';

export default function GodOnlyOfficePage() {
  const query = useInstanceOnlyOfficeSettingsQuery();

  return (
    <GodSettingsGate slug="onlyoffice" data={query.data}>
      {(settings) => <GodOnlyOfficeForm settings={settings} />}
    </GodSettingsGate>
  );
}
