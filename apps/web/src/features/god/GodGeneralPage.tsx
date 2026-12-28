'use client';

import { useGodSectionOn } from '@/hooks/useGodSectionOn';
import GodSettingsGate from './components/GodSettingsGate';
import GodGeneralForm from './components/general/GodGeneralForm';
import {
  useInstanceAgentSettingsQuery,
  useInstanceApiDocsSettingsQuery,
  useInstanceApiKeySettingsQuery,
  useInstanceAuthSettingsQuery,
  useInstanceEmbedSitesQuery,
  useInstanceProjectDefaultsQuery,
  useInstanceSharingSettingsQuery,
} from './services/god.service';

// Each block of the page is one the instance may turn off as general.<block>; the page reads
// the settings of the blocks that are on.
export default function GodGeneralPage() {
  const sectionOn = useGodSectionOn();
  const on = (block: string) => sectionOn?.(`general.${block}`) === true;
  const workspaces = on('workspaces');
  const invites = on('invites');
  const auth = useInstanceAuthSettingsQuery(workspaces || invites).data;
  const defaults = useInstanceProjectDefaultsQuery(on('project-defaults')).data;
  const agents = useInstanceAgentSettingsQuery(on('agents')).data;
  const sharing = useInstanceSharingSettingsQuery(on('sharing')).data;
  const apiDocs = useInstanceApiDocsSettingsQuery(on('api-docs')).data;
  const apiKeys = useInstanceApiKeySettingsQuery(on('api-keys')).data;
  const embed = useInstanceEmbedSitesQuery(on('embed-sites')).data;
  const ready =
    sectionOn !== undefined &&
    (
      [
        [workspaces || invites, auth],
        [on('project-defaults'), defaults],
        [on('agents'), agents],
        [on('sharing'), sharing],
        [on('api-docs'), apiDocs],
        [on('api-keys'), apiKeys],
        [on('embed-sites'), embed],
      ] as const
    ).every(([needed, data]) => !needed || data !== undefined);

  return (
    <GodSettingsGate
      slug="general"
      page
      data={
        ready
          ? { workspaces, invites, auth, defaults, agents, sharing, apiDocs, apiKeys, embed }
          : undefined
      }
    >
      {(data) => <GodGeneralForm {...data} />}
    </GodSettingsGate>
  );
}
