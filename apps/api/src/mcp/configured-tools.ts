import { z } from 'zod';
import { errorMessage } from '#modules/agents/core/helpers/errors';
import { agentOfUser } from '#modules/agents/core/service';
import { extractJsonSchema } from '#modules/agents/core/runtime/tools/json-schema';
import { agentToolSet, type RunnableTool } from '#modules/agents/tools/service';
import { teamMcpEnabled } from '#modules/teams/service';
import { HttpError } from '#shared/lib';
import { isTeamLocked } from '#shared/workspace-locks';
import type { McpInputSchema, ViewedAttachments } from './generate';
import { imageContent, refusal, toolFailure } from './result';

// The configured tools enabled on the agent a key belongs to, which an external agent
// calls over MCP as an internal one calls them in its runs. A person's key has none, nor an
// agent of a team MCP is off for or in a locked workspace, and a name a route tool has is
// left out.
export async function agentMcpTools(
  userId: string,
  taken: Set<string>,
  request?: Request,
): Promise<RunnableTool[]> {
  const agent = await agentOfUser(userId);
  if (!agent || (await isTeamLocked(agent.teamId)) || !(await teamMcpEnabled(agent.teamId))) {
    return [];
  }
  return (await agentToolSet(agent, { request })).filter((tool) => !taken.has(tool.name));
}

export function mcpInputSchema(tool: Pick<RunnableTool, 'inputSchema'>): McpInputSchema {
  const raw = extractJsonSchema(tool.inputSchema);
  if (raw) {
    return { type: 'object', properties: {}, required: [], ...raw } as McpInputSchema;
  }
  const { $schema: _, ...schema } = z.toJSONSchema(tool.inputSchema, {
    io: 'input',
    unrepresentable: 'any',
  }) as Record<string, unknown>;
  return { type: 'object', properties: {}, required: [], ...schema };
}

export async function callConfiguredTool(tool: RunnableTool, args: Record<string, unknown>) {
  let input = args;
  if (!extractJsonSchema(tool.inputSchema)) {
    const parsed = tool.inputSchema.safeParse(args);
    if (!parsed.success) return toolFailure(400, z.prettifyError(parsed.error));
    input = parsed.data as Record<string, unknown>;
  }
  try {
    const result = await tool.run(input);
    if (tool.images) return { content: imageContent(result as ViewedAttachments) };
    return { content: [{ type: 'text' as const, text: JSON.stringify(result ?? null) }] };
  } catch (err) {
    if (err instanceof HttpError) return refusal(err);
    return toolFailure(502, errorMessage(err, 'Tool call failed'));
  }
}
