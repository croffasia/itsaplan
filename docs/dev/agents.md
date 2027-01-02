# AI agents: how they work

Paths are relative to `apps/api/src`. `runtime/` means `modules/agents/core/runtime/`.

## Ownership and access

Agents, configured tools and integration credentials belong to a team. Every project of the
team uses them. An agent's schedules and runs happen in one project. A chat happens in one project,
or across projects from the home page: see [Chat across projects](#chat-across-projects).

### What an agent is

- An agent is a bot user of its team.
- An agent's handle for mentions is unique in its team, ignoring letter case. An agent cannot take a
  handle a person already has.
- An agent is never a project owner.

### What an agent may do in a project

- An agent works in the projects it is a member of, with a role in each, as a person does.
- An agent added from its own settings, or as a team default on a new project, gets the default
  role. The project's member list can change that role.
- An internal agent may do what its role allows, and only through the actions turned on for it.
  Some actions are always on.
- An external agent may do what its role allows.
- An agent detached from a project gets no runs there. Its schedules in the project are kept and
  start no run until the agent is attached again. A run on demand of such a schedule returns 409.
- An external agent's run queued before the detach fails at the agent's next claim, by its runner
  or for its invocation URL. An internal agent's run fails when the api runs it, after its retries.

### Who sees and manages an agent

- A team owner or manager sees every agent of the team.
- A member sees the agents that work in a project of theirs.
- The person who creates an agent is its owner and always sees it.

| Permission | What it gives |
| --- | --- |
| `ai_agents` | `read`: see agents, chat with them, start and read their runs. `create`: create an agent. `edit`: change an agent, add it to the caller's projects, rotate its key, manage its invocation. `delete`: delete an agent |
| `agent_schedules` | The agent schedules of a project |
| `agent_skills` | Read available skills, manage team skills and set an agent's skills |
| `agent_tools` | The team's configured tools, and which tools an agent has |
| `integrations` | The team's integration credentials |
| `agent_usage` | `read`: what agents spent |

- The default role has `ai_agents` `read` and `agent_schedules` `read`.
- Some actions change an agent in every project it works in: editing or deleting it, rotating its
  key, its invocation, and setting its tools or skills. They also need a team owner or manager, or
  a member of every project the agent works in.

### Shared skills

A skill belongs to one team or to one workspace. A team's skill stays private to that team.
In workspace settings, the owner and admins can manage shared skills, including their reference
files. A workspace lock prevents changes. The workspace management routes are not MCP tools.

- With `agent_skills.read`, a team member can read the instructions and reference files of the
  shared skills in the team's workspace. The team library lists them apart from team skills, for
  reading only.
- A team skill and a shared skill are duplicates when `SKILL.md` and the reference files are
  identical. Their names and descriptions can differ.
- The libraries mark duplicates. They also mark a team skill and a shared skill that have the same
  name, letter case included, and different text or files.
- The api compares skills by a stored hash of their files. At its start and then every 60 minutes,
  the api hashes the skills stored without a hash.
- Sharing does not enable a skill. Choosing it for an internal agent requires `agent_skills.edit`
  and the same access to that agent as choosing a team skill. This grants no new tools or roles.
- A team skill cannot be turned on for an agent while the workspace shares a skill of the same
  name. A team skill that is already on stays on.
- Turning on a shared skill turns off the agent's team skill of the same name.
- When both skills of one name are on for an agent, the agent gets only the shared skill.
- Linked agents read the same definition. A workspace admin's edits apply on the next run in
  every team that opted in. Keep secrets out of shared instructions and reference files.
- When a team skill is deleted, each agent that uses it moves to the shared duplicate. Without a
  duplicate the agent moves to the shared skill of the same name. Without either the agent loses
  the skill.
- When a shared skill is deleted, each agent that uses it moves to its team's duplicate, unless
  another shared skill has the name of that duplicate. Otherwise the agent loses the skill. A team
  skill of the same name with different text does not replace a shared one: its author may have no
  access to the agent.
- The library offers to delete each of the marked skills the person may delete. A team skill requires
  `agent_skills.delete` in its team. A shared skill requires the workspace owner or an admin.

## Chat across projects

A person chats with an agent from the home page as well as from a project. A chat from the home
page works in several projects at once.

### Which agents and projects

- The home page lists an agent when the person sees it in one of their projects in the open
  workspace: see [Who sees and manages an agent](#who-sees-and-manages-an-agent).
- An agent with chat turned off is not listed.
- An external agent that works only for its owner is listed for its owner only.
- The chat works in the agent's projects where the person has `ai_agents` `read`. Archived projects
  and the projects of a locked workspace are left out.

### What the agent gets

- The agent's prompt names no project. The agent reads its projects with `list_projects`.
- The chat adds four tools: `list_projects`, `list_issues_all_projects`,
  `search_issues_all_projects` and `list_cycles_all_projects`.
- Every tool call of the chat reaches only the chat's projects. A call to another project gets 403.
- `list_projects` lists only the chat's projects.

### Limitations

- An external agent's chat prompt names every project the agent works in, in a project chat and in
  a chat from the home page.

## Tools and credentials

- Any member of the team can read the integration catalog, the provider models and the credential
  options.
- When a credential is saved, the api asks its service whether it accepts the credential. The api
  refuses only a credential the service rejected, so an outage does not block a save.
- A save that changes the credential answers 409 when another change of that credential was saved
  since it was read. A request that sends only the label is never refused. The web dialog sends
  the credential with every save.
- The web dialog also stops a save when the service did not answer.
- An internal agent gets its configured tools in runs and chat. An external agent gets them over
  MCP.
- Adding a tool of a custom MCP server approves its name, description and input schema at the
  server's URL. After a change of any of them, agents do not get the tool until a member with
  `agent_tools: edit` approves it again. A change of the server's headers or label keeps the
  approval. Only a person signed in to the app adds or approves such a tool, never an API key.
- The review of a changed tool shows the origin of the server's URL. It never shows the path and the
  query, which can hold a token, and only says when they changed.
- A tool is left out of the server's tools when its input schema nests deeper than 100 levels, or
  when the schema does not have the shape MCP requires: `type` is `object`, `properties` is an
  object and `required` is a list of names.
- Every tool of a custom MCP server counts as one that writes, also when the server marks it as
  read-only. A team can pick it in team settings, Approvals, and a run is not retried after a call
  of it.
- An approval rule for such a tool is stored by the tool's name, without the server. It covers the
  tools of that name on every custom MCP server of the team. It stays after the tool or the
  credential is deleted, and applies when they are added again.
- A request for such a tool names the server by the label its credential had when the agent called
  it.
- A call that waits for approval runs only while the tool has the definition and the server address
  it had when the agent called it. Otherwise the approved request fails and the agent is told.

### Limitations

- A tool the instance cannot run, such as a tool of a removed integration, stays listed as
  unsupported. No agent gets it.

## MCP

MCP is turned on in the team's MCP settings, for the team and for each of its projects. An MCP
client reaches a project only while both are on.

An MCP client works as a person, with their API key or MCP sign-in, or as an external agent, with
the agent's API key. Over MCP the client has the same access as over the API: the role of the
person or the agent in the project sets what it may do.

An internal agent does not work through MCP, so the MCP switches do not apply to it.

## Traces

The api writes a trace for each attempt of a run or of a chat answer, of internal and external
agents. A trace holds the steps: each model call, tool call, text and reasoning, with its
input and output. Traces are stored in the `agent_trace` and `agent_trace_span` tables.

### How the steps are recorded

- The api records the steps of an internal agent as Mastra reports them.
- The runner or the invocation endpoint of an external agent reports events: see
  [External run events](#external-run-events). The api builds the steps from them.
- The api takes the team, the agent and the project of a trace from its own rows. A runner
  cannot write steps for another team.
- The api writes the steps of a run attempt as its events arrive, and writes them whole when the
  run ends.
- The api writes the steps of an external agent's chat answer when the answer ends. Deleting the
  thread, the agent or the member's account stops an answer still being written and writes its
  steps first.
- When the api claims a run or a chat answer again, the steps of the attempt before end with the
  error `Runner did not report a result`.
- When an external run is deleted while it works, the cleanup job ends its steps with the same
  error.

### Model calls of external agents

- The runner reports each model call of the coding agent with its model and tokens. The api
  prices the call as it prices a call of an internal agent: see [Cost](#cost).
- Claude Code, opencode, pi, omp and Mastra Code report their model calls. opencode names no
  model, so its calls have tokens and no cost.
- Codex, Antigravity and Copilot report no model calls. Their steps have no tokens.
- An invocation endpoint reports a model call with a `usage` event: see
  [Send the result](../agent-endpoint.md#send-the-result).

### Step times of an external agent

- The runner stamps each event with the time it read the event from the command's output. The api
  moves the stamps to its own clock by the difference it measures on the first batch.
- The api places an event no later than its batch arrived, and at most 60 seconds earlier.
- An event without a stamp gets the time its batch arrived.
- A model call starts at the start of the attempt, at the end of the call before it, or at the
  result of a tool that an earlier call asked for. It ends when the runner reports its tokens.
- A tool call lasts from the event of the call to the event of its result.

### Access

- Only the person who chatted reads the trace of a chat answer, of an internal or an external
  agent. The team's owner does not read it either.
- The trace of a queued run has the readers of the run's steps: see
  [Reading and stopping runs](#reading-and-stopping-runs).

### Retention

- The api deletes a trace when its attempt or answer started more than `traceRetentionDays` ago.
  This instance setting is in `app_setting` key `agents`: 30 days by default, 0 to keep traces.
- The api checks for old traces every 60 minutes by default: Trace cleanup interval in god mode
  Background jobs.
- Deleting a team deletes its traces, also when `traceRetentionDays` is 0.
- The run's answer stays after its traces are deleted.

### Limitations

- The traces of a deleted agent, project or issue stay until the retention deletes them.
- When a command prints a tool call together with its result, the tool call takes 0 seconds.
- Claude Code prints only part of the output of a subagent's model call. The output tokens of
  such a call are lower than the provider bills.

## Counting external agents

The instance setting Track external agents' cost decides whether the work of external agents counts in
AI usage. The setting is `countExternalAgents` in `app_setting` key `agents`, off by
default. A god user changes it in god mode General › Agents.

- The api records the steps of external agents whether the setting is on or off.
- A run attempt counts when the setting was on as its first events arrived. An attempt of a chat
  answer counts when the setting was on as the attempt ended.
- Turning the setting on does not count the work recorded before.
- While the setting is on, the api asks the run refusal hook about each run and chat answer of an
  external agent before its runner or invocation endpoint gets it.
- A refused run fails without a retry. A refused chat answer fails.

## Run time limit

A queued internal run gets `maxRunSeconds` in the instance's agent settings, 240 seconds by
default (10 to 3,600). A shorter limit on the agent takes precedence. By default the timer
includes every model call.

### Separate time for a shared model

For an OpenAI-compatible endpoint that streams chat completions, such as a local llama.cpp
server, enable both settings.

1. In god mode under General › Agents, set **Model wait per run (seconds)** to a value from
   1 to 3,600. The default of 0 disables separate timing (`maxModelWaitSeconds`).
2. On the **OpenAI-compatible (custom)** credential, turn on **Allow extra time for the first
   token** (`waitForFirstToken`). This checkbox appears only with a positive instance allowance.
   Leave it off for endpoints that only send a complete reply.

The run's Steps show the wait inside each model call. It runs from the request until the first
text, reasoning or tool input. An empty opening chunk keeps the timer running. This interval
includes network delay, queueing and prompt processing. It cannot measure queue position.
The rest of the stream and tool execution use the normal run limit.

All calls share one wait allowance. With 300 seconds configured, a first wait of 228 seconds
leaves 72 seconds for later calls. A workspace wall time limit still covers the entire run.
For these calls the api extends the socket idle timeout to cover the wait and requests token
usage from the streaming endpoint. The provider may omit usage counts.

### When a run reaches the limit

- The api saves the run as failed, with the error `Timed out after <N>s` and the text the agent
  wrote before the stop.
- Exhausting the separate allowance fails the run with `Timed out waiting for model output`.
- The api does not retry a timed out run.
- The api retries a run after a provider error while the agent has only read data. After a call of
  a tool that changes something, also a failed call, a provider error ends the run. Check the
  results of its tools before starting another run by hand.
- A tool call in progress is not interrupted. The run stops when the call returns.

### Lease

- The api leases a claimed run for the instance limit plus 60 seconds. When the agent runs lease
  in god mode Background jobs is longer, that lease applies: 300 seconds by default.
- The api extends the current claim by the wait allowance only for a run that uses it.
- When a run outlasts its lease, for example in a long tool call, the api can claim it again
  while it runs.

### Limitations

- The limit does not apply to an external agent. A runner stops its command after a timeout of
  its own: see the [runner README](../../packages/runner/README.md). A run through an invocation
  URL has no time limit.
- A chat with an internal agent has no limit.

## Size limits

| Text | Limit | What is kept |
| --- | --- | --- |
| The answer of a run of any agent, and of an external agent's chat | `maxAnswerChars` in the same setting: 200,000 characters by default, 0 for no limit | The start |
| The error of a run of any agent, and of an external agent's chat | 2,000 characters | The end, with `…` in front when cut |
| The arguments or the result of one tool call: in an external agent's trace and chat, and in an internal agent's chat | 32,000 characters each | The start and the end, with the number of characters cut between them |

- The answer limit does not apply to an internal agent's chat.
- The runner sends the whole answer. The api applies the answer limit.
- When an external agent's command fails with output on stderr, the runner sends the last 2,000
  characters of that output as the error.

## AI usage and cost

The usage pages show the runs, errors, tokens and model cost of agents: Usage in a team's settings,
AI usage in a workspace's settings. The api reads these figures from the traces. External agents
count only while [Track external agents' cost](#counting-external-agents) is on.

### Cost

- A workspace's own price for a model comes before the built-in price table.
- The api works out the cost when a usage page is read. A changed price also changes the cost of
  past calls whose traces are still stored.
- An answer of a chat across projects counts toward the projects its tool calls worked in, split
  equally between them.
- A tool call that lists across projects counts as work in every project it read.
- An answer that worked in no project counts toward no project.
- The figures of a team and of a workspace count every answer whole.
- The built-in price table is `apps/api/src/modules/agents/core/runtime/model-prices.json`. Every
  Monday the `Model prices` workflow merges the models.dev catalog into it and, when a price
  changed, opens a pull request in place of the previous week's. A model the catalog drops keeps
  its last price.
- The workflow pushes with the `MODEL_PRICES_TOKEN` secret, a maintainer's fine-grained token
  with read and write access to contents and pull requests. Without it the workflow fails.
- To merge the catalog by hand, run `bun run prices:update` in `apps/api`.

### Limitations

- A run of an external agent whose command reports no model calls counts with no tokens and no
  cost.
- A model with no own price and no built-in price adds its tokens and no cost.
- The api deletes traces older than the trace retention, 30 days by default. The usage pages have
  no figures for those days.
- A usage page compares a period with the period before it. With the default 30-day period and
  the default retention, the period before is empty.

## API runs

`POST /projects/:projectKey/ai-agents/:agentId/run` (MCP `run_ai_agent`) queues a prompt as a run of
an internal or an external agent. The route answers 202 with the run id at once, so a long run does
not reach a proxy or MCP client timeout.

### How it works

- The run has the trigger `api` and no issue, document or schedule.
- An external agent takes the run through its runner or its invocation URL.
- The run is in the runner queue and in the agent's run history.
- The caller is the initiator of the run. See [Run initiator](#run-initiator).
- An internal agent keeps no context between two API runs: each API run has a thread of its own.
- `GET /agent-runs/:runId` (MCP `get_agent_run`) returns the status, then the answer or the error.
  While the run waits or works, `retryAfterSeconds` says when to read the run again.

### When the run is refused

The route answers 403 in these cases:

- The agent has chat turned off.
- The agent is external, its runner scope is `owner`, and the caller is not its owner.
- The project's workspace is locked (see `docs/dev/access-model.md`). The code is
  `WORKSPACE_LOCKED`.
- The agent is internal, or external while
  [Track external agents' cost](#counting-external-agents) is on, and the run refusal hook of an api
  extension refuses it. The code is `run_refused`. A self-hosted instance has no such extension.

## Run initiator

The initiator is the person an agent's run works for. The prompt of the run tells the agent that
this person asked, and the run refusal hook gets the initiator. A run with no initiator is the
project's own work. The initiator is never an agent.

### Who is the initiator

- **A person starts the run:** that person. A person starts a run by a mention in a comment on an
  issue or a document, a reply to a comment of the agent, a mention added by an edit, a delegation,
  a member field or an API task.
- **A schedule starts the run:** no initiator, also when a person runs the schedule by hand.
- **Another agent starts the run:** the initiator of the run or the chat that agent is in. An agent
  starts a run by a delegation, a member field or an API task. So a chain of agents works for the
  person who started the first run.

### When an agent starts a run

The new run takes its initiator from the run or the chat the agent is in. A client cannot set the
initiator.

| The agent that starts the run                                                  | Initiator of the new run                                                                    |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| An internal agent in a queued run                                              | The initiator of that run                                                                   |
| An internal agent in a chat                                                    | The person who writes in the chat. When an agent writes in the chat, the initiator of the run or the chat that agent is in |
| An external agent in a run                                                     | The initiator of that run                                                                   |
| An agent in any other case: a REST call, or an MCP call without its running run | None                                                                                        |

The api finds the run of an external agent by the run id in its MCP call. The runner gives its
command the run id in `ITSAPLAN_RUN_ID`, and the agent's MCP config sends the id in the
`X-Itsaplan-Run-Id` header. The api takes the run only when it is the agent's own run and is
running. See [Coding agent setup](../runner.md).

### Actions that do not start an agent

- A comment of an agent does not start another agent, also with a mention or a reply. This stops
  agents from starting each other in a loop.
- A comment synced from a repository does not start an agent, also with a mention.
- An agent that delegates an issue to itself, or sets itself in a member field, does not start
  itself.

## Run origin

A run records whom it works for, who started it and in which run. With these, a reader follows a
chain of agent runs back to its first run.

- `requested_by_user_id`: the initiator, the person the run works for (see "Run initiator").
- `started_by_user_id`: the person or the agent that started the run. When a change started it, such
  as a move of an issue into the status a schedule waits for, it is who made the change. Null for a
  timed schedule.
- `parent_run_id`: the run in which the agent started this run. Null when a person, a timed schedule
  or an agent in a chat started it.
- `root_run_id`: the first run of the chain. Null when the run has no parent.
- `schedule_id`: a follow-up after approval or rejection keeps the original schedule.
  It appears in the schedule's history and can be canceled with its other pending runs.

The api finds the parent run the way it finds the initiator: see
[When an agent starts a run](#when-an-agent-starts-a-run).

## Reading and stopping runs

A run has two parts: the answer, with the status, the task and the result, and the steps, with what
the agent did. The steps are the traces of the run's attempts: see [Traces](#traces).

### Who reads and stops a run

- The answer: a team owner or manager, or a member with `ai_agents` `read` in the run's project.
- The steps, and stopping the run: a team owner or manager, or a reader of the answer who is also
  the project owner, has `ai_agents` `create` or `edit`, or is the run's initiator.

### Stopping a run

- A run that waits or works can be stopped. It becomes `canceled` at once.
- The api sends `agent_run.finished` with the person who stopped the run as the actor.
- The run records who stopped it. A run that ended by itself, or that the api ended, records
  nobody.
- An internal agent checks its run every 5 seconds, then stops. A tool call in progress finishes
  first.
- An external runner learns of the stop from its next heartbeat or events call. It kills its
  command and reports nothing more.

### Hidden runs

- When an issue moves to another project, the api cancels the pending runs of the issue and its
  subtasks. The issue, its traces and the queues then show none of its earlier runs, so the new
  project does not see the old project's prompts. The agent's run history shows those runs to the
  members of the old project and to the team owner or manager.
- A run from a private document is read only by the people who can open the document.
- An extension hides the runs it queues on objects of its own from the people who cannot open them
  (`setRunVisibility`).

## External run events

The runner or the invocation endpoint of an external agent reports the work of each attempt as
AG-UI events: the messages, the reasoning, the tool calls and the model calls. The api builds the
steps of the attempt from them: see [Traces](#traces). It keeps the events of an attempt until the
attempt ends.

### Received runs

- An external agent receives an attempt when its runner claims it, or when its invocation endpoint
  answers 2xx or does not answer in time.
- The first received attempt sets `receivedAt` on the run and records `agent_started` on the issue.
- A run without `receivedAt` never reached the agent. Its steps say so.

### Events

- The api takes events only for the current attempt of the run, while that attempt runs.
- Each event has an offset. The api takes only the new events of a batch, so a repeated batch adds
  no copies.
- A batch that leaves a gap after the last offset gets 409. A batch with another session ID gets 409.
- The api records up to 2,000 events or 1 MB for each attempt. After that it acknowledges events
  without storing them, so the runner can still report its result.
- The api records up to 5,000 model calls of an attempt past that limit, so AI usage counts them.
- The api builds the Codex link from the session ID and accepts no URL from the runner.
- A batch may carry `cliSessionId`, the session of a command that is not Codex. The api stores it
  on the run with the Codex session ID, and on no trace, so a stopped run still hands its session
  to the next run.
- A run on an issue, a page or an initiative resumes the session of the latest earlier run of the
  same agent on it that reported one, also when that run was stopped. If a run that reached its
  runner or endpoint fails without recording a session, the next run starts a new session. A run on
  none of them, a cron schedule's or an API task, starts a new session. After an approval or
  rejection, a scheduled run on no issue resumes only the session of the run that asked,
  even if the schedule ran again while the decision was pending.

### Attempts

- The runner sends the attempt number with heartbeats and results. After a new claim of the run,
  the old attempt gets 404. Its command runs until it ends.
- A custom invocation endpoint can leave out the attempt number. The api then does not check it.

## Run list

The run list shows the active and past runs of internal and external agents. The web app shows a
project's list in the side panel next to the AI chat, and a team's and a workspace's list on their
Agent runs pages.

| List | Runs of | Who reads it |
| --- | --- | --- |
| The caller's | Every project where the caller has `ai_agents` `read` | Anyone signed in |
| A project's | The project | A member with `ai_agents` `read` |
| A team's | The team's projects | A team owner or manager, or a workspace admin with `ai_agents` `read` |
| A workspace's | The projects of every team of the workspace | The workspace's owner and admins |

- Every list includes archived projects.
- A list leaves out the runs that [Reading and stopping runs](#reading-and-stopping-runs) hides.
- A run names its issue, document, parent run and first run also when the caller cannot read them.
  Opening one checks access again.
- The list gives the number of queued, running and failed runs. The counts follow every filter but
  the state, so each state shows how many runs it holds.

### Filters

- State: the active runs, waiting and running; the failed runs; or the finished runs, which
  succeeded, failed or were canceled.
- Text: the issue's title or key, the schedule's name or the agent's username.
- Initiators and projects. The choices are the initiators and projects of the list's runs.
- One run, for the view of that run.

## Concurrency limits

Two limits cap how many runs of internal agents work at once. A run over a limit waits in the queue.
Runs of external agents count against neither limit.

- The instance limit is `maxConcurrentRuns` in the same setting: 5 by default, 0 for no limit.
- The workspace limit is set by the workspace owner, up to the instance limit. 0 sets none.
- Among runs that wait for a slot, the older run goes first.
- The runs of one agent on the same issue, document or initiative, or in one conversation of an
  extension, go one at a time, the oldest first. This also holds for external agents.
- A run that waits for its retry keeps its workspace slot, so older runs keep their turn. The
  in-flight count of a project, a team or a workspace includes it, and can thus be higher than the
  running runs of the run list.

## Run states

A run's `status` stays `pending` while it waits and while an agent works on it. `executionState`
tells the two apart:

- `running`: an agent works on the run and its lease is valid. An internal run starts running when
  it gets its slot. An external run starts running with its runner's first heartbeat.
- `queued`: the run waits for its turn, a delay or a retry, or its lease ran out.
- An ended run has the same `executionState` as its `status`.
