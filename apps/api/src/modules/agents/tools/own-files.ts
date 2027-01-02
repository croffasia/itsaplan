import { aiAgent, db } from '@repo/db';
import type { OwnFileAccess } from '@repo/net';
import { eq } from 'drizzle-orm';
import { getMcpApp } from '#mcp/app-ref';
import { AGENT_PROJECT_HEADER, MCP_LOOPBACK_HEADER, setActingUser } from '#shared/mcp-request';
import { currentWork } from '../core/run-initiator';

// Opens an attachment for a configured tool through its route, in process, so no credential leaves
// the api. Opened as anyone, it has no user, and the route answers 401 for a closed file.
export async function openOwnFile(
  agentId: number,
  path: string,
  as: OwnFileAccess,
): Promise<Response> {
  if (as === 'caller') return openAsAgent(agentId, path);
  return getMcpApp().handle(new Request(`http://localhost${path}`));
}

// The route applies the agent's role, the projects of its work and the rules of internal comments.
// An external agent has its configured tools over MCP alone, so the MCP switches apply to it, also
// when an approved call runs outside the MCP request.
async function openAsAgent(agentId: number, path: string): Promise<Response> {
  const [agent] = await db
    .select({ userId: aiAgent.userId, kind: aiAgent.kind })
    .from(aiAgent)
    .where(eq(aiAgent.id, agentId));
  if (!agent) return new Response(null, { status: 404 });
  const projectIds = currentWork()?.projectIds;
  const request = new Request(`http://localhost${path}`, {
    headers: {
      ...(agent.kind === 'external' ? { [MCP_LOOPBACK_HEADER]: '1' } : {}),
      ...(projectIds ? { [AGENT_PROJECT_HEADER]: projectIds.join(',') } : {}),
    },
  });
  setActingUser(request, agent.userId);
  return getMcpApp().handle(request);
}
