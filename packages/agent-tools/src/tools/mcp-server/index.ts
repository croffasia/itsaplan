import type { Integration } from '../../types';
import { mcpServerIcon } from './icon';
import { verifyMcpServer } from './verify';

export const MCP_SERVER_INTEGRATION_KEY = 'mcp_server';

export const mcpServer: Integration = {
  key: MCP_SERVER_INTEGRATION_KEY,
  label: 'Custom MCP server',
  description:
    'Connects an external MCP server over Streamable HTTP so internal agents can discover and call its tools.',
  icon: mcpServerIcon,
  requiresLabel: true,
  credentialSchema: [
    {
      key: 'url',
      label: 'Server URL',
      type: 'url',
      required: true,
      placeholder: 'https://mcp.example.com/mcp',
      help: 'Streamable HTTP endpoint URL of the MCP server. Everyone who can read integrations sees it, so put tokens in Headers.',
    },
    {
      key: 'headers',
      label: 'Headers',
      type: 'headers',
      required: false,
      help: 'Optional HTTP headers sent with every request, such as Authorization or X-Api-Key. Values are encrypted and never returned.',
    },
  ],
  verify: verifyMcpServer,
  tools: [],
};

export {
  McpClient,
  McpHttpError,
  mcpAddressNotAllowedMessage,
  mcpServerConfig,
  mcpToolDefinitionHash,
  formatMcpCallResult,
  MCP_PROTOCOL_VERSION,
  MCP_DISCOVER_TIMEOUT_MS,
  MCP_CALL_TIMEOUT_MS,
  MCP_MAX_LIST_BYTES,
  MCP_MAX_CALL_BYTES,
  MCP_MAX_RESULT_CHARS,
  MCP_MAX_TOOLS,
  MCP_MAX_PAGES,
  type McpToolDefinition,
  type McpServerConfig,
  type McpRequestOptions,
  type McpCallOptions,
} from './client';
