import type { CallToolRequest, Client } from '@modelcontextprotocol/client';

export async function callTool(client: Client, params: CallToolRequest['params']) {
  const result = await client.callTool(params);
  return {
    ...result,
    structuredContent: result.structuredContent as Record<string, unknown> | undefined,
  };
}
