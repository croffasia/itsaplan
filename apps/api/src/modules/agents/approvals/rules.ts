import { agentApprovalRule, db } from '@repo/db';
import { and, eq, inArray } from 'drizzle-orm';
import type { ToolEffect } from '@repo/agent-tools';
import type { McpRouteTool } from '#mcp/generate';

// Which actions of its agents a team wants a person to approve first. An action that only reads
// never waits.

// The tool of an extension an agent moves its request to a channel with. It only says who decides,
// so it never waits itself.
export const CHOOSE_CHANNEL = 'choose_approval_channel';

// A DELETE that only takes a link or a watcher away, which is put back as easily.
const LOSES_NOTHING = new Set([
  'unlink_issues',
  'unlink_document_issue',
  'unlink_document_initiative',
  'remove_issue_watcher',
]);

// Routes that do what an action does and are no tool, so a call of one cannot be stored and carried
// out later. An agent that must ask first is told to take the action instead.
export const SIDE_ROUTES: Record<string, string> = {
  'POST /issues/:issueId/attachments': 'add_attachment',
  'PUT /attachments/:publicId': 'add_attachment',
  'POST /initiatives/:initiativeId/attachments': 'add_attachment',
  'DELETE /initiative-attachments/:publicId': 'delete_attachment',
  'POST /documents/:documentId/assets': 'add_document_asset',
  'POST /documents/:documentId/steps': 'update_document',
  'POST /issues/:issueId/actions/:actionId': 'update_issue',
  'POST /imports/:importId/confirm': 'create_issue',
  'POST /projects/:projectKey/import-jobs': 'create_issue',
  'POST /projects/:projectKey/settings/git/repositories/:repositoryId/issues/import':
    'create_issue',
  'POST /projects/:projectKey/ai-agents/:agentId/run/stream': 'run_ai_agent',
  'POST /projects/:projectKey/ai-agents/:agentId/chat': 'run_ai_agent',
  'POST /ai-agents/:agentId/run/stream': 'run_ai_agent',
  'POST /ai-agents/:agentId/chat': 'run_ai_agent',
  'POST /teams/:teamId/agent-skills/:skillId/references': 'update_agent_skill_reference',
};

export const ACTION_RULES: Record<string, string> = {
  create_attachment_upload: 'add_attachment',
  create_initiative_attachment_upload: 'add_attachment',
  create_document_asset_upload: 'add_document_asset',
  create_chat_attachment_upload: 'upload_chat_attachment',
};

export function ruleActionFor(action: string): string {
  return ACTION_RULES[action] ?? action;
}

export function routeEffect(tool: McpRouteTool): ToolEffect | null {
  if (tool.tier === 'read' || tool.name === CHOOSE_CHANNEL) return null;
  if (tool.tier === 'destructive' && !LOSES_NOTHING.has(tool.name)) return 'delete';
  return tool.annotations.openWorldHint ? 'send' : 'write';
}

export async function askedActions(teamId: number): Promise<Set<string>> {
  const rules = await db
    .select({ action: agentApprovalRule.action })
    .from(agentApprovalRule)
    .where(eq(agentApprovalRule.teamId, teamId));
  return new Set(rules.map((rule) => rule.action));
}

export async function asksFirst(teamId: number, action: string): Promise<boolean> {
  const rules = await db
    .select({ action: agentApprovalRule.action })
    .from(agentApprovalRule)
    .where(and(eq(agentApprovalRule.teamId, teamId), eq(agentApprovalRule.action, action)));
  return rules.length > 0;
}

export async function setRules(teamId: number, actions: string[], ask: boolean): Promise<void> {
  if (ask) {
    await db
      .insert(agentApprovalRule)
      .values(actions.map((action) => ({ teamId, action })))
      .onConflictDoNothing();
    return;
  }
  await db
    .delete(agentApprovalRule)
    .where(and(eq(agentApprovalRule.teamId, teamId), inArray(agentApprovalRule.action, actions)));
}
