import { HelpCircle, MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { API_URL } from '@/lib/api/core/client';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AgentRunnerCodeBlock } from './AgentRunnerCodeBlock';
import { AgentRunnerHelpFile } from './AgentRunnerHelpFile';
import { AgentRunnerHelpStep } from './AgentRunnerHelpStep';

// How to get a runner going, in a sheet that slides up from the bottom of the agent
// editor. It is a walkthrough rather than a field, so it stays out of the form until
// asked for.
//
// One tab per coding agent, each holding the files to copy as they stand: the MCP
// server this instance exposes, the runner config, and the line that starts it. The
// runner knows how to invoke each of these CLIs, so the config only names one; a tab
// differs from the next in where that CLI reads its MCP server from. Where the key
// itself has to be written out, the placeholder is `the-agent-key` rather than
// `$ITSAPLAN_API_KEY`, which on the same screen means the variable the runner sets.

// A coding agent sends the tool list with every model call, so a runner uses catalog
// mode: a few tools listed, the rest found through discover (docs/runner.md).
const MCP_URL = `${API_URL}/mcp?tools=catalog`;

// The MCP server for a client that takes a JSON config file. The key comes from the
// environment the runner sets, so it is not duplicated in a second file.
const MCP_JSON = `{
  "mcpServers": {
    "itsaplan": {
      "type": "http",
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer \${ITSAPLAN_API_KEY}" }
    }
  }
}`;

// Codex takes its MCP servers from config.toml only; bearer_token_env_var reads the
// key from the environment the runner already sets.
const CODEX_TOML = `[mcp_servers.itsaplan]
url = "${MCP_URL}"
bearer_token_env_var = "ITSAPLAN_API_KEY"`;

// Copilot CLI reads the same .mcp.json as Claude Code, but its headers take no
// variable interpolation, so the key is written in as it stands. It picks the file up on
// its own only in a directory the operator has trusted interactively, which is why the
// config below names it.
const COPILOT_MCP = `{
  "mcpServers": {
    "itsaplan": {
      "type": "http",
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer the-agent-key" },
      "tools": ["*"]
    }
  }
}`;

// opencode interpolates {env:VAR} in its config, so the key stays out of the file.
// The model is pinned here: without it a run falls back to the last model used
// interactively, which is not a thing a runner can rely on.
const OPENCODE_JSON = `{
  "$schema": "https://opencode.ai/config.json",
  "model": "anthropic/claude-sonnet-5",
  "mcp": {
    "itsaplan": {
      "type": "remote",
      "url": "${MCP_URL}",
      "enabled": true,
      "headers": { "Authorization": "Bearer {env:ITSAPLAN_API_KEY}" }
    }
  }
}`;

// Antigravity CLI reads its MCP servers from one file per machine — no project file. A
// remote server is named by serverUrl, and its headers take no variable interpolation, so
// the key is written in as it stands.
const ANTIGRAVITY_MCP = `{
  "mcpServers": {
    "itsaplan": {
      "serverUrl": "${MCP_URL}",
      "headers": { "Authorization": "Bearer the-agent-key" }
    }
  }
}`;

const AGENTS = [
  {
    id: 'claude',
    label: 'Claude Code',
    // Claude Code picks up .mcp.json from the directory it runs in, the working folder,
    // so the runner config needs nothing for it. The instance's server lands on top
    // of what the machine already has, so the operator's own servers, skills and
    // memory stay in the run.
    agent: 'claude',
    files: [{ name: '.mcp.json', code: MCP_JSON }],
  },
  {
    id: 'codex',
    label: 'Codex',
    // Codex reads its servers from ~/.codex/config.toml only — no project file — so
    // this one is written once per machine. --skip-git-repo-check is what lets the
    // working directory be something other than a git repository.
    agent: 'codex',
    args: ['--skip-git-repo-check'],
    files: [{ name: '~/.codex/config.toml', code: CODEX_TOML }],
  },
  {
    id: 'copilot',
    label: 'Copilot CLI',
    agent: 'copilot',
    args: ['--additional-mcp-config', '@.mcp.json'],
    files: [{ name: '.mcp.json', code: COPILOT_MCP }],
  },
  {
    id: 'opencode',
    label: 'Opencode',
    agent: 'opencode',
    files: [{ name: 'opencode.json', code: OPENCODE_JSON }],
  },
  {
    id: 'antigravity',
    label: 'Antigravity CLI',
    // The binary is `agy`. It has to be signed in once interactively: a headless run
    // uses the credentials that session cached.
    agent: 'antigravity',
    files: [{ name: '~/.gemini/config/mcp_config.json', code: ANTIGRAVITY_MCP }],
  },
  {
    id: 'pi',
    label: 'Pi',
    // Pi reaches an MCP server through an extension rather than on its own, and the
    // extension is what reads .mcp.json from the directory the run starts in.
    agent: 'pi',
    note: 'runnerHelpPiAdapter',
    files: [{ name: '.mcp.json', code: MCP_JSON }],
  },
  {
    id: 'omp',
    label: 'Oh My Pi',
    // The binary is `omp`. It reads .mcp.json from the directory it runs in and
    // interpolates the variable in the header, so the key stays out of the file.
    agent: 'omp',
    files: [{ name: '.mcp.json', code: MCP_JSON }],
  },
  {
    id: 'mastracode',
    label: 'Mastra Code',
    agent: 'mastracode',
    files: [{ name: '.mcp.json', code: MCP_JSON }],
  },
  // A command of its own turns the preset off: the runner then knows nothing about
  // what it runs, keeps no session for it, and hands it the task on stdin.
  {
    id: 'custom',
    label: '',
    command: './run-agent.sh',
    files: [],
  },
] as const;

// The CLIs most operators reach for keep a tab of their own; the rest sit behind the
// menu at the end of the row, which is what keeps the row from outgrowing the sheet as
// presets are added. The count is fixed rather than measured: the labels are short and
// known, and a row that re-counted itself on resize would move under the pointer.
const TABBED = 4;

// Only what the runner cannot work out on its own. `cwd` is left out: the agent runs in
// the folder the runner starts in, the one that holds these files. Concurrency, poll
// interval and timeout keep their defaults.
function configFile(preset: {
  agent?: string;
  args?: readonly string[];
  command?: string;
}): string {
  return JSON.stringify(
    {
      url: API_URL,
      apiKey: 'the-agent-key',
      ...(preset.agent ? { agent: preset.agent } : { command: preset.command }),
      ...(preset.args ? { args: preset.args } : {}),
    },
    null,
    2,
  );
}

export const RUN_COMMAND = 'npx -y @itsaplan/runner';

export function AgentRunnerHelpSheet() {
  const t = useTranslations('teams.agents');
  const tCommon = useTranslations('common');
  const [agent, setAgent] = useState<string>('claude');
  const hidden = AGENTS.slice(TABBED).find((a) => a.id === agent);
  const labelOf = (a: (typeof AGENTS)[number]) =>
    a.id === 'custom' ? t('runnerHelpTabCustom') : a.label;

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-1.5">
          <HelpCircle className="size-4" />
          {t('runnerHelpOpen')}
        </Button>
      </SheetTrigger>
      {/* Full height with the scroll inside: the tabs hold snippets of different
          lengths, and a sheet that resized to each of them would jump under the
          pointer. */}
      <SheetContent side="bottom" className="flex h-dvh flex-col">
        <SheetHeader>
          <SheetTitle>{t('runnerHelpTitle')}</SheetTitle>
        </SheetHeader>
        <div className="mx-auto w-full max-w-[720px] flex-1 space-y-6 overflow-y-auto px-4 pb-8">
          <AgentRunnerHelpStep n={1} title={t('runnerHelpKey')}>
            <p className="text-xs text-muted-foreground">{t('runnerHelpKeyHint')}</p>
          </AgentRunnerHelpStep>

          <AgentRunnerHelpStep n={2} title={t('runnerHelpMcp')}>
            <p className="text-xs text-muted-foreground">{t('runnerHelpMcpHint')}</p>
          </AgentRunnerHelpStep>

          <AgentRunnerHelpStep n={3} title={t('runnerHelpTool')}>
            <p className="text-xs text-muted-foreground">{t('runnerHelpToolHint')}</p>
          </AgentRunnerHelpStep>

          <AgentRunnerHelpStep n={4} title={t('runnerHelpRun')}>
            <p className="text-xs text-muted-foreground">{t('runnerHelpFolder')}</p>
            <Tabs value={agent} onValueChange={setAgent}>
              <TabsList variant="line">
                {AGENTS.slice(0, TABBED).map((a) => (
                  <TabsTrigger key={a.id} value={a.id}>
                    {labelOf(a)}
                  </TabsTrigger>
                ))}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      // Matches TabsTrigger's line variant, and reads as the active tab
                      // while the agent chosen from it is the one shown.
                      data-state={hidden ? 'active' : 'inactive'}
                      className="relative -mb-px inline-flex h-full items-center gap-1 border-b-2 border-transparent px-1 py-1 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors data-[state=active]:border-foreground data-[state=active]:text-foreground"
                    >
                      {hidden ? labelOf(hidden) : tCommon('more')}
                      <MoreHorizontal className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {AGENTS.slice(TABBED).map((a) => (
                      <DropdownMenuItem key={a.id} onSelect={() => setAgent(a.id)}>
                        {labelOf(a)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </TabsList>
              {AGENTS.map((a) => (
                <TabsContent key={a.id} value={a.id} className="space-y-3 pt-3">
                  {'note' in a && <p className="text-xs text-muted-foreground">{t(a.note)}</p>}
                  {a.files.map((f) => (
                    <AgentRunnerHelpFile
                      key={f.name}
                      name={f.name}
                      place={t(f.name.startsWith('~/') ? 'runnerHelpInHome' : 'runnerHelpInFolder')}
                      code={f.code}
                    />
                  ))}
                  <AgentRunnerHelpFile
                    name="itsaplan-runner.json"
                    place={t('runnerHelpInFolder')}
                    code={configFile(a)}
                  />
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">{t('runnerHelpStart')}</p>
                    <AgentRunnerCodeBlock code={`cd /path/to/working-dir\n${RUN_COMMAND}`} />
                  </div>
                </TabsContent>
              ))}
            </Tabs>
          </AgentRunnerHelpStep>

          <AgentRunnerHelpStep n={5} title={t('runnerHelpCheck')}>
            <p className="text-xs text-muted-foreground">{t('runnerHelpCheckHint')}</p>
          </AgentRunnerHelpStep>
        </div>
      </SheetContent>
    </Sheet>
  );
}
