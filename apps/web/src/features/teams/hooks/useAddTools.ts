import { useMemo, useState } from 'react';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import type { IntegrationMeta, IntegrationOption } from '@/lib/api/endpoints/integrations';
import {
  useConfiguredToolOptionsQuery,
  useCreateConfiguredTool,
  useMcpServerToolsQuery,
} from '@/services/customTools.service';
import { useIntegrationOptionsQuery } from '@/services/integrations.service';
import {
  credentialKeyOf,
  matchingTools,
  toolEntries,
  type ToolIntegration,
  type ToolOption,
} from '../utils/toolCatalog';

// One integration in the add-tool dialog, with what the team already holds for it.
export interface ToolIntegrationEntry {
  integration: ToolIntegration;
  // The tools the search leaves.
  tools: ToolOption[];
  credentials: IntegrationOption[];
  // The credential its tools are added on, null for none.
  credentialId: number | null;
  // False for a locked one or one missing its credential: its tools cannot be selected.
  ready: boolean;
  // Tools already configured on that credential. The API answers 409 for a duplicate.
  added: string[];
  // The selected tools that are not added yet.
  pending: ToolOption[];
}

// The state of the add-tool dialog: the catalog split by integration, and by group where an
// integration lists its groups apart, in the order the dialog lists them, a selection that
// spans them, and one credential per integration to add its tools on, which its groups share.
export function useAddTools(
  teamId: number,
  catalog: IntegrationMeta[],
  onDone: (added: ConfiguredTool[]) => void,
) {
  const baseIntegrations = useMemo(() => toolEntries(catalog), [catalog]);
  const credentials = useIntegrationOptionsQuery(teamId, 'tool').data;
  const configured = useConfiguredToolOptionsQuery(teamId).data;
  const mcpServers = useMcpServerToolsQuery(teamId).data;
  const create = useCreateConfiguredTool(teamId);

  const integrations = useMemo(() => {
    const mcpMeta = catalog.find((i) => i.key === 'mcp_server');
    const mcpEntries: ToolIntegration[] = (mcpServers ?? []).map((server) => ({
      key: `mcp_server:${server.credentialId}`,
      label: server.label,
      description: mcpMeta?.description,
      icon: mcpMeta?.icon,
      takesCredential: true,
      needsCredential: true,
      locked: false,
      recommended: false,
      fixedCredentialId: server.credentialId,
      of: {
        key: 'mcp_server',
        label: mcpMeta?.label ?? 'Custom MCP server',
        icon: mcpMeta?.icon,
      },
      tools: server.tools.map((tool) => ({
        toolKey: tool.key,
        label: tool.name,
        name: tool.name,
        description: tool.description,
        scopes: [],
        group: null,
      })),
    }));
    return [...baseIntegrations, ...mcpEntries];
  }, [baseIntegrations, catalog, mcpServers]);

  const [query, setQuery] = useState('');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  // null picks no credential for an integration whose credential is optional.
  const [chosen, setChosen] = useState<Record<string, number | null>>({});
  const [busy, setBusy] = useState(false);

  const all = useMemo<ToolIntegrationEntry[]>(
    () =>
      integrations.map((integration) => {
        const key = credentialKeyOf(integration);
        const own = (credentials ?? []).filter((c) => c.integrationKey === key);
        let credentialId: number | null = null;
        if (integration.fixedCredentialId != null) {
          credentialId = integration.fixedCredentialId;
        } else if (integration.takesCredential) {
          credentialId = key in chosen ? chosen[key] : (own[0]?.id ?? null);
        }
        const ready =
          !integration.locked &&
          (integration.fixedCredentialId != null || !integration.needsCredential || own.length > 0);
        const added = (configured ?? [])
          .filter((c) => c.credentialId === credentialId)
          .map((c) => c.toolKey);
        return {
          integration,
          tools: matchingTools(integration, query),
          credentials: own,
          credentialId,
          ready,
          added,
          pending: ready
            ? integration.tools.filter(
                (o) => selected.includes(o.toolKey) && !added.includes(o.toolKey),
              )
            : [],
        };
      }),
    [integrations, credentials, configured, chosen, query, selected],
  );

  const entries = all.filter(
    (e) => e.tools.length > 0 || (e.integration.fixedCredentialId != null && query.trim() === ''),
  );
  const active =
    entries.find((e) => e.integration.key === activeKey) ??
    // A group listed apart opens when picked, so the row it is folded under stays folded.
    entries.find((e) => e.ready && !e.integration.of) ??
    entries.find((e) => !e.integration.of) ??
    entries[0] ??
    null;
  const pending = all.filter((e) => e.pending.length > 0);

  async function submit() {
    setBusy(true);
    try {
      const added: ConfiguredTool[] = [];
      for (const entry of pending) {
        for (const tool of entry.pending) {
          added.push(
            await create.mutateAsync({
              toolKey: tool.toolKey,
              credentialId: entry.credentialId ?? undefined,
            }),
          );
        }
      }
      onDone(added);
    } catch {
      setBusy(false);
    }
  }

  return {
    loading: credentials === undefined || configured === undefined || mcpServers === undefined,
    query,
    setQuery,
    entries,
    active,
    open: setActiveKey,
    selected,
    toggle: (toolKeys: string[], on: boolean) =>
      setSelected((prev) =>
        on ? [...new Set([...prev, ...toolKeys])] : prev.filter((k) => !toolKeys.includes(k)),
      ),
    clear: () => setSelected([]),
    setCredential: (integrationKey: string, credentialId: number | null) =>
      setChosen((prev) => ({ ...prev, [integrationKey]: credentialId })),
    pending,
    busy,
    submit,
  };
}
