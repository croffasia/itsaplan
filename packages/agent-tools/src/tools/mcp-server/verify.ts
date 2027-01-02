import { UrlNotAllowedError } from '@repo/net';
import type { CredentialCheck, ToolConfig } from '../../types';
import { McpClient, McpHttpError, mcpServerConfig } from './client';

export async function verifyMcpServer(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  const client = new McpClient(mcpServerConfig(credential));
  try {
    await client.listTools({ signal });
    return 'valid';
  } catch (err) {
    if (err instanceof UrlNotAllowedError) throw err;
    if (err instanceof McpHttpError && (err.status === 401 || err.status === 403)) {
      return 'rejected';
    }
    return 'unavailable';
  }
}
