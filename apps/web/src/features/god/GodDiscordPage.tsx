'use client';

import GodSettingsGate from './components/GodSettingsGate';
import GodDiscordForm from './components/discord/GodDiscordForm';
import { useInstanceDiscordSettingsQuery } from './services/god.service';

export default function GodDiscordPage() {
  const query = useInstanceDiscordSettingsQuery();

  return (
    <GodSettingsGate slug="discord" data={query.data}>
      {(settings) => <GodDiscordForm settings={settings} />}
    </GodSettingsGate>
  );
}
