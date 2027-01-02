import type { ApprovalAction } from '@/lib/api/endpoints/agentApprovals';
import type { IntegrationMeta } from '@/lib/api/endpoints/integrations';
import type { ToolIntegrationEntry } from '../hooks/useAddTools';
import { matchingTools, nameInIntegration, type ToolIntegration } from './toolCatalog';

// The group of the app's own actions, as the api names it.
export const APP_GROUP = 'app';

// What an action belongs to: the app, an integration, or a source of the team's own tools.
export interface ApprovalGroup {
  key: string;
  label: string;
  integration?: Pick<IntegrationMeta, 'label' | 'kind' | 'icon'>;
}

// The groups the team's agents have actions in, the app's first.
export function approvalGroups(
  catalog: IntegrationMeta[],
  sources: string[],
  labels: { app: string; own: string },
): ApprovalGroup[] {
  return [
    { key: APP_GROUP, label: labels.app },
    ...sources.map((key) => ({ key, label: labels.own })),
    ...catalog
      .filter((one) => one.tools.length > 0 || one.key === 'mcp_server')
      .map((one) => ({ key: one.key, label: one.label, integration: one })),
  ];
}

export const approvalGroupOf = (
  groups: ApprovalGroup[],
  action: Pick<ApprovalAction, 'group' | 'groupLabel'>,
): ApprovalGroup =>
  groups.find((one) => one.key === action.group) ?? {
    key: action.group,
    label: action.groupLabel ?? action.group,
  };

// What the action does beyond its title. The rest of a description tells an agent how to call it.
export function approvalActionNote({
  title,
  description,
}: Pick<ApprovalAction, 'title' | 'description'>): string {
  const first = description.match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? description;
  const plain = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\d]+/gu, ' ')
      .trim();
  return plain(first) === plain(title) ? '' : first;
}

// What cannot be taken back comes first.
const EFFECTS: ApprovalAction['effect'][] = ['delete', 'send', 'write'];

// The actions as the add dialog lists them: an entry per group that has any.
export function approvalEntries(
  groups: ApprovalGroup[],
  actions: ApprovalAction[],
  selected: string[],
  query: string,
  effectLabel: (effect: ApprovalAction['effect']) => string,
): ToolIntegrationEntry[] {
  return groups.flatMap((group) => {
    const own = actions.filter((action) => action.group === group.key);
    if (own.length === 0) return [];
    const integration: ToolIntegration = {
      key: group.key,
      label: group.label,
      icon: group.integration?.icon,
      takesCredential: false,
      needsCredential: false,
      locked: false,
      recommended: false,
      tools: EFFECTS.flatMap((effect) =>
        own
          .filter((action) => action.effect === effect)
          .map((action) => ({
            toolKey: action.action,
            label: action.title,
            name: nameInIntegration(action.title, group.label),
            description: approvalActionNote(action),
            scopes: [],
            group: effectLabel(effect),
          })),
      ),
    };
    const added = own.filter((action) => action.ask).map((action) => action.action);
    return [
      {
        integration,
        tools: matchingTools(integration, query),
        credentials: [],
        credentialId: null,
        ready: true,
        added,
        pending: integration.tools.filter((tool) => selected.includes(tool.toolKey)),
      },
    ];
  });
}
