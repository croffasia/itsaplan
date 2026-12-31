# Coding agent setup

[`@itsaplan/runner`](https://www.npmjs.com/package/@itsaplan/runner) runs an external agent
on your own machine. It has a preset for each of eight coding agent CLIs. A preset builds
the command itself: the flags for an unattended run, and the session resume.

Each preset needs two files in the working directory:

- the CLI's own config, which points it at the MCP server of your instance,
- `itsaplan-runner.json`, which points the runner at your instance.

The CLI's config sends two headers: the agent's key, and the id of the run the agent works on
(`X-Itsaplan-Run-Id`). The runner sets both for the command, as `ITSAPLAN_API_KEY` and
`ITSAPLAN_RUN_ID`. With the run id, a run the agent starts, such as by delegating an issue, works
for the person of the agent's run. Without it, that run is the project's work.

This page holds both files for each preset, and the notes that apply to that CLI. The
runner's own settings are in its
[README](https://github.com/croffasia/itsaplan/blob/main/packages/runner/README.md).

The instance can also send the tasks to an endpoint that you run. See
[Agent endpoint](agent-endpoint.md).

MCP must reach the project. It is on for a new project by default. The instance owner sets that
default in god mode, under Project defaults. A team owner or manager turns it on or off for each
project in the team's settings, under MCP. The team's MCP access, on the same page, must be on too.
It is on by default.

## Tool list

`/mcp` lists 13 tools in about 4,000 tokens:

- The most used tools are called directly: `get_current_user`, `list_projects`,
  `get_project`, `get_issue_by_number`, `search_issues`, `list_issues`, `create_issue`,
  `update_issue` and `add_comment`.
- `discover` finds every other tool by the words of its name and description, best match
  first, or by its exact name. It returns the tool's description, its input schema and the
  execute tool that runs it. Everyday words are understood, such as "ticket" for an issue,
  "wiki" for a document or "sprint" for a cycle. The query is in English, as the tools are.
- `execute_read`, `execute_write` and `execute_destructive` run a discovered tool:
  `{ "name": "delete_label", "arguments": { ... } }`. `execute_read` accepts the tools that
  only read, `execute_write` those that create or change data, and `execute_destructive`
  those that delete or revoke data.

A direct call of a tool that is not listed also works. Permissions, validation and rate
limits are the same for each way to call a tool.

Add `?tools=all` to the url to list every tool, more than 200 of them. A client that loads
all tool definitions at the start of a session spends about 150,000 tokens on that list. Use
it with a client that loads the definitions on demand:

```json
"url": "http://localhost:3000/mcp?tools=all"
```

`?tools=catalog` selects the default list. Any other value of `tools` is refused with
HTTP 400.

### Tools a client confirms

A client can ask a person before it calls a tool with `destructiveHint: true`. The hint
depends on the key:

- For a person, each tool that changes or deletes existing data has it, and so does
  `execute_write`.
- For an agent, only the tools that delete or revoke data have it. Nobody is there to approve
  the calls of an unattended run.

## Claude Code

Claude Code reads `.mcp.json` from the working directory:

```json
{
  "mcpServers": {
    "itsaplan": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer ${ITSAPLAN_API_KEY}",
        "X-Itsaplan-Run-Id": "${ITSAPLAN_RUN_ID}"
      }
    }
  }
}
```

`itsaplan-runner.json`:

```json
{
  "url": "http://localhost:3000",
  "apiKey": "the key you copied on creation",
  "agent": "claude",
  "cwd": "/Users/me/work/my-repo"
}
```

- Claude Code uses this server in addition to the servers that the machine already has.
  Your own MCP servers, skills and memory stay available in the run. For a file in a
  different location, set `"args": ["--mcp-config", "/path/to/mcp.json"]`.
- The preset passes `--permission-mode auto`. No person is available to approve an action.
  A classifier thus examines each action, MCP tool calls included. Repeat the flag in
  `args` to select a different mode.
- The preset also passes `--output-format stream-json --include-partial-messages`. This
  stream gives the chat answer word by word, and includes the tool calls.
  `--append-system-prompt` gives Claude Code the context of the run.

## Codex

Codex reads its MCP servers from `~/.codex/config.toml`. `bearer_token_env_var` and
`env_http_headers` take the key and the run id from the environment that the runner sets:

```toml
[mcp_servers.itsaplan]
url = "http://localhost:3000/mcp"
bearer_token_env_var = "ITSAPLAN_API_KEY"
env_http_headers = { "X-Itsaplan-Run-Id" = "ITSAPLAN_RUN_ID" }
```

`itsaplan-runner.json`:

```json
{
  "url": "http://localhost:3000",
  "apiKey": "the key you copied on creation",
  "agent": "codex",
  "cwd": "/path/to/working-dir",
  "args": ["--skip-git-repo-check"]
}
```

- Codex has no system-prompt flag. The preset puts the context of the run before the task.
  The preset sends both on stdin.
- The preset passes `-c sandbox_mode="workspace-write"`. Codex then writes only in the
  working directory. The preset uses a config override and not `--sandbox`, because
  `codex exec resume` does not accept that flag. `codex exec resume` runs each message
  after the first one. Each argument that you add must thus be applicable to `codex exec`
  and to `codex exec resume`.
- Add `--skip-git-repo-check` only if the working directory is not a git repository.

## Antigravity CLI

Antigravity CLI reads its MCP servers from `~/.gemini/config/mcp_config.json`, one file
per machine. Its headers take no variables, so you write the key in the file. Its calls thus
name no run, and a run the agent starts is the project's work. A remote server is named by
`serverUrl`, not by `url` or `httpUrl`:

```json
{
  "mcpServers": {
    "itsaplan": {
      "serverUrl": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer the-agent-key" }
    }
  }
}
```

`itsaplan-runner.json`:

```json
{
  "url": "http://localhost:3000",
  "apiKey": "the key you copied on creation",
  "agent": "antigravity",
  "cwd": "/path/to/working-dir"
}
```

- The binary is `agy`. Sign in once by running it interactively.
- Antigravity CLI has no system-prompt flag, and it does not read stdin. The preset thus
  sends the context of the run and the task in one `-p` argument.
- The preset passes `--dangerously-skip-permissions`. Antigravity CLI then does not wait
  for an approval. Without the flag a denied tool call still exits `0`.
- The preset passes `--output-format stream-json` and `--print-timeout 24h`. The stream
  gives the chat answer as it is written, includes the tool calls, and names the
  conversation that the session resume uses. The raised timeout leaves `timeoutMs` to end
  a long task.
- One MCP config per machine means one key. `apiKeys` and `agents` still run several
  agents, but they all reach the instance as the agent whose key is in that file.

## GitHub Copilot CLI

GitHub Copilot CLI reads `.mcp.json` from the working directory, but only once you have
trusted that directory interactively. `--additional-mcp-config` loads the same file
without that step, which is what the runner config below passes. Its headers accept no
variables. You thus write the key in the file, and its calls name no run, as Antigravity's do:

```json
{
  "mcpServers": {
    "itsaplan": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer the-agent-key" },
      "tools": ["*"]
    }
  }
}
```

`itsaplan-runner.json`:

```json
{
  "url": "http://localhost:3000",
  "apiKey": "the key you copied on creation",
  "agent": "copilot",
  "cwd": "/path/to/working-dir",
  "args": ["--additional-mcp-config", "@.mcp.json"]
}
```

- Copilot CLI has no system-prompt flag, and it does not read stdin. The preset thus sends
  the context of the run and the task in one `-p` argument.
- The preset passes `--allow-all-tools` and `--no-ask-user`. Copilot CLI then does not
  wait for an approval. It still denies a path outside the working directory, and the run
  continues and exits `0`. Add `--add-dir` or `--allow-all-paths` to `args` for a task that
  needs one.
- The preset passes `--output-format json`. This stream gives the chat answer as it is
  written, and includes the tool calls. Its last line names the session, which
  `--session-id` resumes.

## opencode

opencode reads `opencode.json` from the working directory. It expands `{env:VAR}`. The key
thus stays out of the file:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "model": "anthropic/claude-sonnet-5",
  "mcp": {
    "itsaplan": {
      "type": "remote",
      "url": "http://localhost:3000/mcp",
      "enabled": true,
      "headers": {
        "Authorization": "Bearer {env:ITSAPLAN_API_KEY}",
        "X-Itsaplan-Run-Id": "{env:ITSAPLAN_RUN_ID}"
      }
    }
  }
}
```

`itsaplan-runner.json`:

```json
{
  "url": "http://localhost:3000",
  "apiKey": "the key you copied on creation",
  "agent": "opencode",
  "cwd": "/path/to/working-dir"
}
```

- `opencode run` takes the prompt as an argument and does not read stdin. The preset thus
  sends the context of the run and the task in one argument.
- Set `model` as `provider/model`. opencode supports many providers. Without this key, a
  run uses the model of the last interactive session. Run `opencode auth login` to make a
  provider available.

## Pi

Pi reads MCP servers through the `pi-mcp-adapter` extension. Install it once:

```bash
pi install npm:pi-mcp-adapter
```

The extension reads `.mcp.json` from the working directory:

```json
{
  "mcpServers": {
    "itsaplan": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer ${ITSAPLAN_API_KEY}",
        "X-Itsaplan-Run-Id": "${ITSAPLAN_RUN_ID}"
      }
    }
  }
}
```

`itsaplan-runner.json`:

```json
{
  "url": "http://localhost:3000",
  "apiKey": "the key you copied on creation",
  "agent": "pi",
  "cwd": "/path/to/working-dir"
}
```

- The preset passes `-p --mode json`. The stream gives the chat answer word by word, the
  tool calls, and the session id on the first line. `--session-id` resumes that session.
- The preset sends the task on stdin. `--append-system-prompt` gives Pi the context of
  the run.
- Print mode does not wait for tool approval. `--approve` is only project-trust for
  `.pi/settings.json`, not tool permission.
- Sign in once with `pi` interactively so a provider is available.
- Headers in `.mcp.json` expand `${ITSAPLAN_API_KEY}` and `${ITSAPLAN_RUN_ID}` only if your
  `pi-mcp-adapter` version does. If they stay literal, write the key in the file the way
  Copilot's config does.

## Oh My Pi

Oh My Pi reads `.mcp.json` from the working directory:

```json
{
  "mcpServers": {
    "itsaplan": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer ${ITSAPLAN_API_KEY}",
        "X-Itsaplan-Run-Id": "${ITSAPLAN_RUN_ID}"
      }
    }
  }
}
```

`itsaplan-runner.json`:

```json
{
  "url": "http://localhost:3000",
  "apiKey": "the key you copied on creation",
  "agent": "omp",
  "cwd": "/path/to/working-dir"
}
```

- The binary is `omp`. Sign in once by running it interactively.
- The preset passes `-p --mode json --auto-approve`. No person is available to approve a
  tool. Repeat `--approval-mode` in `args` to pick `write` instead of skipping every
  prompt.
- `--mode json` is the same stream Pi writes. `--resume` takes the session id from the
  opening line.
- `--append-system-prompt` gives Oh My Pi the context of the run.
- Headers in `.mcp.json` expand `${ITSAPLAN_API_KEY}` and `${ITSAPLAN_RUN_ID}` only if your Oh My
  Pi build does. If they stay literal, write the key in the file the way Copilot's config does.

## Mastra Code

Mastra Code reads `.mcp.json` from the working directory. It expands `${ITSAPLAN_API_KEY}`
in the headers, so the key stays out of the file:

```json
{
  "mcpServers": {
    "itsaplan": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer ${ITSAPLAN_API_KEY}",
        "X-Itsaplan-Run-Id": "${ITSAPLAN_RUN_ID}"
      }
    }
  }
}
```

`itsaplan-runner.json`:

```json
{
  "url": "http://localhost:3000",
  "apiKey": "the key you copied on creation",
  "agent": "mastracode",
  "cwd": "/path/to/working-dir"
}
```

- The binary is `mastracode`. Sign in to a model provider once by running it interactively.
- The preset passes `--prompt -` and sends the task on stdin. Mastra Code has no
  system-prompt flag. The preset thus puts the context of the run before the task.
- The preset passes `--permission-mode auto`. Mastra Code then approves each tool and does
  not wait for a person.
- The preset passes `--output jsonl`. The stream gives the chat answer as it is written,
  includes the tool calls, and names the thread that `--thread` resumes.
- Add `--model provider/model` to `args` to choose the model of the run.
