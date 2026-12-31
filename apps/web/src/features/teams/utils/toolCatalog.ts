import type { IntegrationMeta } from '@/lib/api/endpoints/integrations';

export interface ToolOption {
  toolKey: string;
  label: string;
  // The label inside its integration's list, without the integration's name in front.
  name: string;
  description: string;
  // OAuth scopes the credential's token must carry for this tool (may be empty).
  scopes: string[];
  group: string | null;
}

export interface ToolIntegration {
  key: string;
  label: string;
  description?: string;
  icon?: IntegrationMeta['icon'];
  website?: string;
  // Its tools are added on a credential, or with none when it is optional.
  takesCredential: boolean;
  needsCredential: boolean;
  // Comes with another edition: its tools are listed and cannot be added.
  locked: boolean;
  // Listed first, with a star. An integration's groups listed apart are listed by name.
  recommended: boolean;
  tools: ToolOption[];
  // An entry of an integration that lists its groups apart: the integration, whose row the
  // dialog lists its entries under and whose credentials their tools are added on.
  of?: { key: string; label: string; icon?: IntegrationMeta['icon'] };
  // Fixed to one credential (a registered custom MCP server whose tools belong to it alone).
  fixedCredentialId?: number;
}

// The integration whose credentials an entry's tools are added on, and its name.
export const credentialKeyOf = (entry: ToolIntegration) => entry.of?.key ?? entry.key;
export const integrationLabelOf = (entry: ToolIntegration) => entry.of?.label ?? entry.label;

export interface ToolSection {
  group: string | null;
  tools: ToolOption[];
}

// A tool's label without its integration's name in front, for a list that already names
// the integration.
export function nameInIntegration(label: string, integration: string): string {
  return label.startsWith(`${integration} `) ? label.slice(integration.length + 1) : label;
}

// The tool integrations of the catalog that offer a tool. An integration with none
// only stores credentials for another feature.
export function toolIntegrations(catalog: IntegrationMeta[]): ToolIntegration[] {
  return catalog
    .filter((i) => i.kind === 'tool' && i.tools.length > 0)
    .map((i) => ({
      key: i.key,
      label: i.label,
      description: i.description,
      icon: i.icon,
      website: i.website,
      takesCredential: i.credentialSchema.length > 0,
      needsCredential: i.credentialSchema.length > 0 && !i.credentialOptional,
      locked: !!i.locked,
      recommended: !!i.recommended,
      tools: i.tools.map((tool) => ({
        toolKey: tool.key,
        label: tool.label,
        name: nameInIntegration(tool.label, i.label),
        description: tool.description,
        scopes: tool.scopes ?? [],
        group: tool.group ?? null,
      })),
    }));
}

const byName = (a: string, b: string) => a.localeCompare(b);

// The entries of the add-tool dialog in the order it lists them: the recommended integrations
// first, then the rest, each by name. An integration that lists its groups apart (`groups`)
// gives an entry under its own name for the tools of no group it names, then an entry per group
// by name, named after the group and holding its tools.
export function toolEntries(catalog: IntegrationMeta[]): ToolIntegration[] {
  const listed = catalog.flatMap((meta) => {
    const [integration] = toolIntegrations([meta]);
    if (!integration) return [];
    const groups = [...(meta.groups ?? [])].sort((a, b) => byName(a.name, b.name));
    return [{ integration, groups }];
  });
  listed.sort(
    (a, b) =>
      Number(b.integration.recommended) - Number(a.integration.recommended) ||
      byName(a.integration.label, b.integration.label),
  );
  return listed.flatMap(({ integration, groups }) => {
    if (groups.length === 0) return [integration];
    const named = groups.map((g) => g.name);
    const of = { key: integration.key, label: integration.label, icon: integration.icon };
    const rest = {
      ...integration,
      of,
      tools: integration.tools.filter((o) => !named.includes(o.group ?? '')),
    };
    const apart = groups.map((group) => ({
      ...integration,
      key: `${integration.key}/${group.name}`,
      label: group.name,
      description: group.description,
      icon: group.icon,
      of,
      tools: integration.tools
        .filter((o) => o.group === group.name)
        .map((o) => ({ ...o, name: nameInIntegration(o.label, group.name), group: null })),
    }));
    return [rest, ...apart].filter((entry) => entry.tools.length > 0);
  });
}

// A row of the add-tool dialog's list: one entry, or the entries of an integration that lists
// its groups apart, folded under its name.
export interface ToolRailRow<E> {
  key: string;
  label: string;
  icon?: IntegrationMeta['icon'];
  recommended: boolean;
  entries: E[];
  folds: boolean;
}

// The rows of the list, from entries in the order toolEntries gives them.
export function toolRail<E extends { integration: ToolIntegration }>(
  entries: E[],
): ToolRailRow<E>[] {
  const rows: ToolRailRow<E>[] = [];
  for (const entry of entries) {
    const { integration } = entry;
    const last = rows[rows.length - 1];
    const of = integration.of;
    if (of && last?.folds && last.key === of.key) {
      last.entries.push(entry);
      continue;
    }
    const owner = of ?? integration;
    rows.push({
      key: owner.key,
      label: owner.label,
      icon: owner.icon,
      recommended: integration.recommended,
      entries: [entry],
      folds: !!of,
    });
  }
  return rows;
}

// The tools of an integration a search leaves, each word of it on its own. A query that matches
// the integration's name keeps all of them.
export function matchingTools(integration: ToolIntegration, query: string): ToolOption[] {
  const q = query.trim().toLowerCase();
  if (!q || [integration.label, integration.of?.label].some((l) => l?.toLowerCase().includes(q))) {
    return integration.tools;
  }
  const words = q.split(/\s+/);
  return integration.tools.filter((o) => {
    const texts = [o.label, o.description, ...o.scopes].map((text) => text.toLowerCase());
    return words.every((word) => texts.some((text) => text.includes(word)));
  });
}

// Tools split by group in catalog order, the tools with no group first.
export function toolSections(tools: ToolOption[]): ToolSection[] {
  const sections: ToolSection[] = [];
  for (const tool of tools) {
    const section = sections.find((s) => s.group === tool.group);
    if (section) section.tools.push(tool);
    else sections.push({ group: tool.group, tools: [tool] });
  }
  return sections.sort((a, b) => Number(a.group !== null) - Number(b.group !== null));
}
