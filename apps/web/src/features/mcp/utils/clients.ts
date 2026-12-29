import { API_URL } from '@/lib/api/core/client';
import type { McpClientIconName } from './clientIcons';

// The MCP endpoint clients connect to; the transport is Streamable HTTP at /mcp.
export const MCP_URL = `${API_URL}/mcp`;

// The literal the reader swaps for their own key. Passed to the messages as a value:
// angle brackets in a message are parsed as rich-text tags.
export const API_KEY_PLACEHOLDER = '<API_KEY>';

export type McpMethod = 'oauth' | 'apiKey';

const { protocol, hostname } = new URL(API_URL);
const isHttps = protocol === 'https:';
const isLoopback = hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.');

// The api serves OAuth only over HTTPS or on a loopback host.
export const MCP_METHODS: McpMethod[] = isHttps || isLoopback ? ['oauth', 'apiKey'] : ['apiKey'];

export interface McpStep {
  key?: `steps.${
    | 'claudeOpen'
    | 'pasteUrl'
    | 'claudeOAuth'
    | 'claudeConnect'
    | 'chatgptCopy'
    | 'chatgptAdd'
    | 'chatgptName'
    | 'chatgptCreate'
    | 'chatgptInstall'
    | 'runInTerminal'
    | 'addToFile'
    | 'signInWhenAsked'
    | 'vscodeSignIn'
    | 'otherAdd'
    | 'otherOAuth'
    | 'otherSignIn'
    | 'sendHeader'}`;
  file?: string;
  code?: string;
  // Makes the step a button that copies the server URL and opens this page.
  copyAndOpen?: string;
}

export interface McpClient {
  id: string;
  // Product names stay as they are written by their makers. The generic entry has none.
  label?: string;
  // The tab's name, when the full one leaves no room for the row to stay on one line.
  tabLabel?: string;
  icon?: McpClientIconName;
  introKey?: `intro.${'claude' | 'chatgpt' | 'terminal' | 'grokBuild' | 'vscode'}`;
  noteKey?: `notes.${'claude' | 'vscode' | 'claudeDesktop'}`;
  // Opens the app with the server filled in. The steps are then the manual way.
  installLink?: (appName: string) => string;
  steps: McpStep[];
  // The app connects from its maker's servers, so it cannot reach a plain HTTP address.
  unreachable?: boolean;
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

const keyHeaders = { Authorization: `Bearer ${API_KEY_PLACEHOLDER}` };

const grokBuildConfig = (headers?: typeof keyHeaders) =>
  json({ mcpServers: { itsaplan: { url: MCP_URL, headers } } });

const vscodeConfig = (headers?: typeof keyHeaders) =>
  json({ servers: { itsaplan: { type: 'http', url: MCP_URL, headers } } });

const devinConfig = (headers?: typeof keyHeaders) =>
  json({ mcpServers: { itsaplan: { url: MCP_URL, transport: 'http', headers } } });

// Each client finds the OAuth sign-in from the server URL alone.
const OAUTH_CLIENTS: McpClient[] = [
  {
    id: 'claude',
    label: 'Claude',
    icon: 'claude',
    unreachable: !isHttps,
    introKey: 'intro.claude',
    installLink: (appName) =>
      'https://claude.ai/customize/connectors?modal=add-custom-connector' +
      `&connectorName=${encodeURIComponent(appName)}&connectorUrl=${encodeURIComponent(MCP_URL)}`,
    steps: [
      { key: 'steps.claudeOpen' },
      { key: 'steps.pasteUrl' },
      { key: 'steps.claudeOAuth' },
      { key: 'steps.claudeConnect' },
    ],
    noteKey: 'notes.claude',
  },
  {
    id: 'claude-code',
    label: 'Claude Code',
    icon: 'claudeCode',
    introKey: 'intro.terminal',
    steps: [
      { code: `claude mcp add --transport http itsaplan ${MCP_URL}` },
      { code: 'claude mcp login itsaplan' },
    ],
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    icon: 'chatgpt',
    unreachable: !isHttps,
    introKey: 'intro.chatgpt',
    steps: [
      { key: 'steps.chatgptCopy', copyAndOpen: 'https://chatgpt.com/plugins' },
      { key: 'steps.chatgptAdd' },
      { key: 'steps.chatgptName' },
      { key: 'steps.chatgptCreate' },
      { key: 'steps.chatgptInstall' },
    ],
  },
  {
    id: 'codex',
    label: 'Codex',
    icon: 'codex',
    // The command finds the OAuth sign-in itself and opens the browser for it.
    steps: [
      { key: 'steps.runInTerminal', code: `codex mcp add itsaplan --url ${MCP_URL}` },
      { key: 'steps.signInWhenAsked' },
    ],
  },
  {
    id: 'grok-build',
    label: 'Grok Build',
    icon: 'grokBuild',
    introKey: 'intro.grokBuild',
    // btoa takes Latin characters only, and href spells an international domain in them.
    installLink: () =>
      'cursor://anysphere.cursor-deeplink/mcp/install?name=itsaplan' +
      `&config=${encodeURIComponent(btoa(JSON.stringify({ url: new URL(MCP_URL).href })))}`,
    steps: [
      { key: 'steps.addToFile', file: '~/.cursor/mcp.json', code: grokBuildConfig() },
      { key: 'steps.signInWhenAsked' },
    ],
  },
  {
    id: 'vscode',
    label: 'VS Code',
    icon: 'vscode',
    introKey: 'intro.vscode',
    installLink: () =>
      `vscode:mcp/install?${encodeURIComponent(
        JSON.stringify({ name: 'itsaplan', type: 'http', url: MCP_URL }),
      )}`,
    steps: [
      { key: 'steps.addToFile', file: '.vscode/mcp.json', code: vscodeConfig() },
      { key: 'steps.vscodeSignIn' },
    ],
    noteKey: 'notes.vscode',
  },
  {
    id: 'devin',
    label: 'Devin Desktop',
    tabLabel: 'Devin',
    icon: 'devin',
    steps: [
      { key: 'steps.addToFile', file: '~/.config/devin/mcp_config.json', code: devinConfig() },
      { key: 'steps.signInWhenAsked' },
    ],
  },
  {
    id: 'other',
    steps: [
      { key: 'steps.otherAdd' },
      { key: 'steps.pasteUrl' },
      { key: 'steps.otherOAuth' },
      { key: 'steps.otherSignIn' },
    ],
  },
];

const API_KEY_CLIENTS: McpClient[] = [
  {
    id: 'claude-code',
    label: 'Claude Code',
    icon: 'claudeCode',
    steps: [
      {
        key: 'steps.runInTerminal',
        code: `claude mcp add --transport http itsaplan ${MCP_URL} \\
  --header "Authorization: ${keyHeaders.Authorization}"`,
      },
    ],
  },
  {
    id: 'claude-desktop',
    label: 'Claude Desktop',
    icon: 'claude',
    steps: [
      {
        key: 'steps.addToFile',
        file: 'claude_desktop_config.json',
        code: json({
          mcpServers: {
            itsaplan: {
              command: 'npx',
              args: [
                '-y',
                'mcp-remote',
                MCP_URL,
                ...(isHttps || isLoopback ? [] : ['--allow-http']),
                '--header',
                'Authorization:${AUTH_HEADER}',
              ],
              // Claude Desktop on Windows breaks an argument that holds a space.
              env: { AUTH_HEADER: keyHeaders.Authorization },
            },
          },
        }),
      },
    ],
    noteKey: 'notes.claudeDesktop',
  },
  {
    id: 'codex',
    label: 'Codex',
    icon: 'codex',
    steps: [
      {
        key: 'steps.addToFile',
        file: '~/.codex/config.toml',
        code: `[mcp_servers.itsaplan]
url = "${MCP_URL}"
http_headers = { "Authorization" = "${keyHeaders.Authorization}" }`,
      },
    ],
  },
  {
    id: 'grok-build',
    label: 'Grok Build',
    icon: 'grokBuild',
    steps: [
      { key: 'steps.addToFile', file: '~/.cursor/mcp.json', code: grokBuildConfig(keyHeaders) },
    ],
  },
  {
    id: 'vscode',
    label: 'VS Code',
    icon: 'vscode',
    steps: [{ key: 'steps.addToFile', file: '.vscode/mcp.json', code: vscodeConfig(keyHeaders) }],
    noteKey: 'notes.vscode',
  },
  {
    id: 'devin',
    label: 'Devin Desktop',
    tabLabel: 'Devin',
    icon: 'devin',
    steps: [
      {
        key: 'steps.addToFile',
        file: '~/.config/devin/mcp_config.json',
        code: devinConfig(keyHeaders),
      },
    ],
  },
  {
    id: 'other',
    steps: [{ key: 'steps.sendHeader', code: `Authorization: ${keyHeaders.Authorization}` }],
  },
];

export const MCP_CLIENTS: Record<McpMethod, McpClient[]> = {
  oauth: OAUTH_CLIENTS,
  apiKey: API_KEY_CLIENTS,
};
