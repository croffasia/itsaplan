import { getTool, type ToolEffect } from '@repo/agent-tools';
import { getMcpApp } from '#mcp/app-ref';
import { routeTools } from '#mcp/generate';
import { listAgentToolOptions } from '../tools/service';
import { ACTION_RULES, askedActions, routeEffect } from './rules';

// The actions a team decides about: what an agent can change in the app, and in the services
// the team's configured tools reach. An action that only reads is not among them.

const APP_GROUP = 'app';

export interface ApprovalAction {
  action: string;
  title: string;
  description: string;
  // APP_GROUP, an integration's key, or a source of the team's own tools.
  group: string;
  // The integration's name, null for the app and for the team's own tools.
  groupLabel: string | null;
  effect: ToolEffect;
  // Whether the team added it to those a person approves first.
  ask: boolean;
}

// Every action the team can decide about, the added ones and the rest.
export async function listApprovalActionOptions(teamId: number): Promise<ApprovalAction[]> {
  const [asked, configured] = await Promise.all([
    askedActions(teamId),
    listAgentToolOptions(teamId),
  ]);
  const actions = new Map<string, ApprovalAction>();
  for (const tool of routeTools(getMcpApp())) {
    if (tool.name in ACTION_RULES) continue;
    const effect = routeEffect(tool);
    if (!effect) continue;
    actions.set(tool.name, {
      action: tool.name,
      title: tool.annotations.title ?? tool.name,
      description: tool.description,
      group: APP_GROUP,
      groupLabel: null,
      effect,
      ask: asked.has(tool.name),
    });
  }
  for (const tool of configured) {
    if (!tool.effect || !tool.supported) continue;
    actions.set(tool.toolKey, {
      action: tool.toolKey,
      title: tool.label,
      description: tool.description ?? '',
      group: tool.source ?? tool.integrationKey,
      groupLabel: getTool(tool.toolKey)?.integration.label ?? null,
      effect: tool.effect,
      ask: asked.has(tool.toolKey),
    });
  }
  return [...actions.values()].sort(
    (a, b) =>
      Number(a.group === APP_GROUP) - Number(b.group === APP_GROUP) ||
      (a.groupLabel ?? '').localeCompare(b.groupLabel ?? '') ||
      a.title.localeCompare(b.title),
  );
}

// A page of the actions a person approves first. The actions come from the route table and the
// team's tools, not from one query, so the window is cut from the whole list.
export async function listApprovalActions(
  teamId: number,
  filter: { search?: string; groups?: string[] },
  { limit, offset }: { limit: number; offset: number },
): Promise<{ items: ApprovalAction[]; total: number }> {
  // Each word on its own, so "create label" finds "Create a label".
  const words = (filter.search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const rows = (await listApprovalActionOptions(teamId)).filter(
    (row) =>
      row.ask &&
      words.every((word) =>
        [row.title, row.action, row.groupLabel].some((text) => text?.toLowerCase().includes(word)),
      ) &&
      (!filter.groups || filter.groups.includes(row.group)),
  );
  return { items: rows.slice(offset, offset + limit), total: rows.length };
}
