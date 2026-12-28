import { API_URL } from '@/lib/api/core/client';

// The MCP endpoint clients connect to; the transport is Streamable HTTP at /mcp.
export const MCP_URL = `${API_URL}/mcp`;

interface McpClientBase {
  // Product names stay as they are written by their makers; only the generic entry
  // carries a key instead (labelKey).
  label: string;
  labelKey?: 'other';
}

export interface McpKeyClient extends McpClientBase {
  file?: string;
  noteKey?: `notes.${'claudeCode' | 'vscode' | 'claudeDesktop' | 'other'}`;
  code: string;
}

export interface McpStep {
  key: `oauth.steps.${
    | 'claudeOpen'
    | 'pasteUrl'
    | 'claudeOAuth'
    | 'claudeConnect'
    | 'chatgptOpen'
    | 'chatgptOAuth'
    | 'chatgptInstall'
    | 'chatgptSignIn'
    | 'terminalAdd'
    | 'terminalSignIn'
    | 'addToFile'
    | 'signInWhenAsked'
    | 'vscodeSignIn'
    | 'otherAdd'
    | 'otherOAuth'
    | 'otherSignIn'}`;
  file?: string;
  code?: string;
}

export interface McpOAuthClient extends McpClientBase {
  steps: McpStep[];
  noteKey?: `oauth.notes.${'claude' | 'chatgpt' | 'vscode'}`;
}

// Snippets are taken verbatim from each tool's own docs. <API_KEY> is a placeholder
// the user swaps for a personal key.
export const MCP_KEY_CLIENTS: McpKeyClient[] = [
  {
    label: 'Claude Code',
    noteKey: 'notes.claudeCode',
    code: `claude mcp add --transport http plan ${MCP_URL} \\
  --header "Authorization: Bearer <API_KEY>"`,
  },
  {
    label: 'Grok Build',
    file: '~/.cursor/mcp.json',
    code: `{
  "mcpServers": {
    "plan": {
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer <API_KEY>" }
    }
  }
}`,
  },
  {
    label: 'VS Code',
    file: '.vscode/mcp.json',
    noteKey: 'notes.vscode',
    code: `{
  "servers": {
    "plan": {
      "type": "http",
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer <API_KEY>" }
    }
  }
}`,
  },
  {
    label: 'Devin Desktop',
    file: '~/.config/devin/mcp_config.json',
    code: `{
  "mcpServers": {
    "plan": {
      "url": "${MCP_URL}",
      "transport": "http",
      "headers": { "Authorization": "Bearer <API_KEY>" }
    }
  }
}`,
  },
  {
    label: 'Claude Desktop',
    file: 'claude_desktop_config.json',
    noteKey: 'notes.claudeDesktop',
    code: `{
  "mcpServers": {
    "plan": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote", "${MCP_URL}",
        "--header", "Authorization: Bearer <API_KEY>"
      ]
    }
  }
}`,
  },
  {
    label: 'Other',
    labelKey: 'other',
    noteKey: 'notes.other',
    code: MCP_URL,
  },
];

// Each client finds the OAuth sign-in from the server URL alone.
export const MCP_OAUTH_CLIENTS: McpOAuthClient[] = [
  {
    label: 'Claude',
    steps: [
      { key: 'oauth.steps.claudeOpen' },
      { key: 'oauth.steps.pasteUrl' },
      { key: 'oauth.steps.claudeOAuth' },
      { key: 'oauth.steps.claudeConnect' },
    ],
    noteKey: 'oauth.notes.claude',
  },
  {
    label: 'ChatGPT',
    steps: [
      { key: 'oauth.steps.chatgptOpen' },
      { key: 'oauth.steps.chatgptOAuth' },
      { key: 'oauth.steps.chatgptInstall' },
      { key: 'oauth.steps.chatgptSignIn' },
    ],
    noteKey: 'oauth.notes.chatgpt',
  },
  {
    label: 'Claude Code',
    steps: [
      {
        key: 'oauth.steps.terminalAdd',
        code: `claude mcp add --transport http plan ${MCP_URL}`,
      },
      { key: 'oauth.steps.terminalSignIn', code: 'claude mcp login plan' },
    ],
  },
  {
    label: 'Grok Build',
    steps: [
      {
        key: 'oauth.steps.addToFile',
        file: '~/.cursor/mcp.json',
        code: `{
  "mcpServers": {
    "plan": {
      "url": "${MCP_URL}"
    }
  }
}`,
      },
      { key: 'oauth.steps.signInWhenAsked' },
    ],
  },
  {
    label: 'VS Code',
    steps: [
      {
        key: 'oauth.steps.addToFile',
        file: '.vscode/mcp.json',
        code: `{
  "servers": {
    "plan": {
      "type": "http",
      "url": "${MCP_URL}"
    }
  }
}`,
      },
      { key: 'oauth.steps.vscodeSignIn' },
    ],
    noteKey: 'oauth.notes.vscode',
  },
  {
    label: 'Devin Desktop',
    steps: [
      {
        key: 'oauth.steps.addToFile',
        file: '~/.config/devin/mcp_config.json',
        code: `{
  "mcpServers": {
    "plan": {
      "url": "${MCP_URL}",
      "transport": "http"
    }
  }
}`,
      },
      { key: 'oauth.steps.signInWhenAsked' },
    ],
  },
  {
    label: 'Other',
    labelKey: 'other',
    steps: [
      { key: 'oauth.steps.otherAdd' },
      { key: 'oauth.steps.pasteUrl' },
      { key: 'oauth.steps.otherOAuth' },
      { key: 'oauth.steps.otherSignIn' },
    ],
  },
];
