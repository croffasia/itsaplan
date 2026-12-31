'use client';

import { useIntegrationCatalogQuery } from '@/services/integrations.service';

// Maps a model provider key to the label the integration catalog gives it, falling back
// to the key itself while the catalog loads or for a provider it does not carry. The
// catalog holds no team data but is served per team: it is read through the agent's own,
// since the chat on the workspace's Home has no open project to take one from.
export function useProviderLabel(teamId: number) {
  const catalog = useIntegrationCatalogQuery(teamId).data ?? [];
  return (key: string) => catalog.find((entry) => entry.key === key)?.label ?? key;
}
