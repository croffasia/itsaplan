import { aiAgent, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import { getMcpApp } from '#mcp/app-ref';
import { AGENT_PROJECT_HEADER, MCP_LOOPBACK_HEADER, setActingUser } from '#shared/mcp-request';
import { currentWork } from '../core/run-initiator';

// Opens an attachment for a configured tool through its route, in process and as the agent. The
// route applies the agent's role, the projects of its work and the rules of internal comments,
// and no credential leaves the api. An external agent has its configured tools over MCP alone, so
// the MCP switches apply to it, also when an approved call runs outside the MCP request.
export async function openAsAgent(agentId: number, path: string): Promise<Response> {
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
