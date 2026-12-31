import { useTranslations } from 'next-intl';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import type { IntegrationMeta } from '@/lib/api/endpoints/integrations';
import { integrationOf } from '@/utils/integrationLabels';
import type { ToolSourceEntry } from '../types/toolSource';
import { nameInIntegration } from '../utils/toolCatalog';

// A configured tool as the agent editor shows it.
export interface AgentToolView {
  tool: ConfiguredTool;
  // The label without the integration's name, which `group` carries.
  name: string;
  // The integration, or the team's own tools for a tool of a source.
  group: string;
  // The credential's label, which tells two accounts of one integration apart.
  account?: string;
  // The integration and the credential, for two accounts whose labels are the same.
  groupKey: string;
  integration: Pick<IntegrationMeta, 'label' | 'kind' | 'icon'>;
  // The full label, the integration and the credential, which a search also matches; the
  // group of a tool of a source names neither.
  search: string;
  // Why no agent gets it, when none does.
  warning?: string;
}

export function useAgentToolViews(
  tools: ConfiguredTool[],
  catalog: IntegrationMeta[],
  sources: ToolSourceEntry[],
): AgentToolView[] {
  const t = useTranslations('teams.tools');
  return tools.map((tool) => {
    const integration = integrationOf(catalog, tool.integrationKey);
    const credential =
      tool.credentialLabel ??
      (tool.credentialId != null ? t('credentialFallback', { id: tool.credentialId }) : null);
    const locked =
      !!integration.locked ||
      sources.some((one) => one.kind === 'locked' && one.key === tool.source);
    let warning: string | undefined;
    if (tool.definitionChanged) warning = t('definitionChanged');
    else if (!tool.supported) warning = t(locked ? 'locked' : 'unavailable');
    return {
      tool,
      name: tool.source ? tool.label : nameInIntegration(tool.label, integration.label),
      group: tool.source ? t('ownTools') : integration.label,
      account: tool.source ? undefined : (credential ?? undefined),
      groupKey: tool.source ? 'own' : `${tool.integrationKey}:${tool.credentialId ?? ''}`,
      integration,
      search: [tool.label, integration.label, credential].filter(Boolean).join(' '),
      warning,
    };
  });
}
