# Tasks

Progress of this fork's edition. Edition code goes in `apps/web/src/ee/` (web) and new
modules under `apps/api/src/modules/` (api). The feature list follows the Team and Pro rows of
the upstream README; each feature is written here from scratch.

## Setup

- [x] Fork `croffasia/itsaplan` to `luuhai48/itsaplan`, add `upstream` remote
- [x] `bun install`, `bun run setup` (Develop): `.env`, `apps/web/.env`, `.env.test`, Postgres + RustFS, migrations
- [x] `apps/web/src/ee/` entry, `@/cloud` resolves to it through `apps/web/tsconfig.json`
- [x] `proEdition` in `ee/proEdition.ts`, on with `EDITION=pro`
- [x] Brand: Zuna (`ee/brand.ts`), placeholder Z mark and `public/zuna-icon.svg`
- [ ] Zuna logo: replace the placeholder mark and tab icon
- [x] Edition gate: `EDITION=pro` env flag, read by api (`shared/edition.ts`) and web (`RuntimeEnv`)
- [x] API `Limits` provider: none needed, the core's `NO_LIMITS` already gives a self-hosted instance no ceilings. Add one in `applyEdition()` (`shared/edition.ts`) if Zuna is hosted with plans
- [ ] AGPL-3.0 section 13: offer the source to every user of the interface (link to `github.com/luuhai48/itsaplan`); sidebar link removed, needs another place
- [ ] CI on the fork: enable Actions, check `.github/workflows/ci.yml` runs
- [ ] Docker images of the edition built and tested

## Tracker

- [x] Unlimited workspaces: `POST /workspaces` (`modules/workspace-creation`), "New workspace" dialog (`ee/WorkspaceRailActions.tsx`)
- [x] Workspace dashboard: `GET /workspaces/:id/dashboard` (`modules/workspace-dashboard`), page in `ee/dashboard/`
- [ ] Import from Jira
- [ ] Import from Asana

## AI agents

- [x] Agent workflows (`modules/agent-workflows`, `ee/workflows`): canvas editor on React Flow, triggers by hand, cron, issue event, webhook; send back with a round limit; run history with tokens and cost per step. Extra agent tools still open
- [x] Extra integrations for agents: Exa (`apps/api/src/modules/exa`), registered in `applyEdition()`. ScrapeCreators (193 endpoint tools in `tools/scrapecreators/tools.ts`) is still locked
- [x] HTTP tools (`modules/http-tools`, `ee/http-tools`): a team defines a tool that calls one endpoint of an HTTP service credential (base URL, optional key); the agent fills path, query and body parameters
- [x] Smaller model context: runner MCP configs use `?tools=catalog` (about 3k tokens of tools, not 44k); `get_project` over MCP answers with the board fields, `view: "full"` for the role and permissions
- [x] Advanced AI analytics: by person, trigger, schedule, tools, run time, workflow (`modules/agent-analytics-extras`, `ee/AgentAnalyticsExtras.tsx`)
- [ ] Self-hosted web search for agents, as edition integrations with a base URL: SearXNG (search) and self-hosted Firecrawl or Crawl4AI (read pages). Private hosts need `SSRF_ALLOWED_HOSTS`
- [x] AI budgets per workspace, team, project (`modules/agent-budgets`, page in `ee/agent-budgets/`). Monthly USD limits from trace costs, enforced through `setRunRefusal`
- [x] AI budgets per person (same module, scope `person`)

### AI in the tracker

- [ ] Triage on create: an agent suggests the type, labels, priority, assignee and a possible duplicate of a new issue; a person accepts with one click, or the agent applies them itself where the project allows it
- [ ] Duplicate detection: similar open issues are shown while a new one is typed. Keyword search first, semantic search once it exists
- [ ] Write the issue: a rough line becomes a full issue in the project's template: steps, expected and actual result, acceptance criteria
- [ ] Split an issue: an agent proposes subtasks with estimates; the person approves the list before they are created
- [x] Thread summary (`modules/issue-summary`, `ee/thread-summary`): an "AI summary" section on an issue with 3 or more comments; one model call with no tools through `askModel`, by the first of the team's default agents with an AI provider, then any internal agent in the project. Counted in analytics as trigger `summary` and refused like a run over budget
- [ ] Estimate help: points suggested from similar closed issues and the time they took

### AI planning and reports

- [ ] Cycle planning: the backlog issues that fit the next cycle, by velocity, priority and each person's load
- [ ] Cycle review: when a cycle ends, a Docs page with what shipped, what slipped and why, and the scope added during it
- [ ] Digests: daily or weekly, per person or per project, in the app, by email or in a chat channel: what changed, what is blocked, what is due
- [ ] Risk warnings: issues likely to slip are flagged: no activity for a set number of days, blocked, an overloaded assignee, a close due date
- [ ] Ask your data: a question about the project's figures is answered with a chart, through `create_chart` and the analytics queries

### AI knowledge

- [ ] Semantic search over issues, comments, Docs and notes by meaning. Needs pgvector: a Postgres image with it in every compose file and the Helm chart. A worker job embeds what changed; the embedding provider is set in god mode. Today agents find content by keywords only: issues with typo tolerance, Docs by substring, notes not at all
- [ ] Ask the project: a question is answered from Docs, issues, comments and notes, with links to the sources. An internal agent gets one `search_knowledge` tool over the projects it works in. After semantic search
- [ ] Docs from issues: release notes or a changelog page from the issues closed in a cycle or release
- [ ] Meeting notes to issues: pasted notes or a transcript become issues, assigned to the people the agent recognises

### AI and code

- [ ] PR summary on the issue: when a pull request links to an issue, an agent writes what changed and whether it covers the acceptance criteria
- [ ] Issue to pull request: an assigned issue goes to a runner agent (Claude Code, Codex) that opens a pull request and links it
- [ ] Error tracker intake: a Sentry or GlitchTip webhook comes in through a workflow; an agent groups repeats into one issue with the stack trace

### Agent platform

- [ ] Tool search: an internal agent gets a search tool and loads the other tools when it needs them (Mastra `ToolSearchProcessor`), so a short message does not send every tool schema
- [ ] Agent memory per project: facts an agent learns are kept and reused across chats, and can be read and edited in settings
- [ ] Approval before writes: an agent's deletes, or any of its writes, wait for a person to approve them in the inbox
- [ ] Agent evaluations: a set of test prompts per agent, run after a model or prompt change to catch a worse answer before users do
- [ ] Model fallback: a second model takes over when the agent's provider fails or rate-limits it

## Security

- [ ] SAML or OIDC and SCIM per workspace
- [x] Audit log: admin and security changes and sign-ins, with who, where and from which IP. The workspace owner reads their workspace's log; god mode reads the instance log or every workspace and sets the retention (30 days by default). Search, a period filter and CSV export

## Integrations

- [x] Mattermost connection: the workspace owner connects a Mattermost server with a bot's access token, stored encrypted. The owner and admins link projects to the channels the bot is in. An assignee is mentioned by the Mattermost account with the same email address only when the owner turns matching on. God mode sets an instance server that every workspace without its own posts through
- [x] Issue notifications to a linked channel: each link picks its events from the webhook events (created, status changed, assigned, commented, …). Posts are sent after the request and are not retried
- [x] Agents in chat channels (Mattermost): each internal agent is a bot; `@agent` in a channel or thread, or a direct message, gives it a task in the project the message names, the only one it shares with the person, or the one they pick when asked. The agent answers in the thread and does only what both it and the person who asked may do; a person with no matching account is refused
- [ ] The same agent chat for Slack and Discord, on top of the core's connections there

## Requests

- [ ] Requests from outside the team
- [ ] Request intake: a public form or an email becomes an issue; an agent asks follow-up questions, suggests similar issues and sends it to the right project
- [ ] Requests through the API and MCP
- [ ] Public forms
- [ ] Help center portal

## Interface

- [x] Account pages (`/account/*`): a sidebar of the account sections, always shown left of the content (`FullPageView`). The preferences page's own section rail moves right of the content
- [x] Compact table (`TableView` `compact`): priority icon, ID and title, the other values at the row's end; no column header, empty values left out. Used by the cycle board and Work items. Column widths cannot be dragged in it
- [x] Cycle page: one page, no Issues/Progress tabs. The issues as a table (the default layout), the details and report in a 420px sidebar on the right (`CycleIssuesSidebar`): goal, done ring, scope, days left, burnup, people and labels (a row filters the board), time in columns, moved and added issues. `/cycles/:id/progress` redirects to the cycle
- [x] Cycle progress as a ring and a percentage (`ProgressRing`, `ProgressPercent`) in the cycle header, the cycles list and the cycle popover. Initiatives and the checklist gate keep the bar
- [x] Filter button labelled "Filter" (`FilterBar`)
- [x] Sidebar: Cycles holds All cycles, Current and Upcoming (`SidebarWorkNav`), the last two only while such a cycle exists
- [x] Table default properties include Type. A board with saved settings keeps its columns: turn Type on in Display
- [x] Work items open as a table by default (`useViewEditor`). The All tab keeps the layout last picked
- [x] Agent pages with their own URLs: `/agents/new`, `/agents/:id` in a project, `/settings/ai-agents/:id` in team settings (`useAgentRoute`, `TeamAiAgentRouteSheet`). The project's Agents page edits an agent the user may manage
- [x] Workflow pages with their own URLs: `/agents/workflows/:id`. Run history pages by 50
- [x] An agent with no AI provider adds one in place (`AgentModelSection`), and the new provider is selected
- [x] Agent projects checklist shows each project's description
- [x] Runner walkthrough: which folder each file goes in, start the runner from that folder
- [x] Team settings: AI Team › "Integrations" is named "AI providers"
- [x] File attachments in Docs: any file uploads to a page from the toolbar, the `/` menu, paste or drop, and shows as a file block (`file` node in `@repo/editor`) with its name, size and a download link. PDFs, videos and audio play in the page; Office, CSV and text files open in the attachment viewer. In Markdown the block is raw HTML around a plain link, so export and import keep it
- [ ] Desktop notifications from a SharedWorker over SSE. Today each tab polls `/sync/rev` and the tab itself calls `new Notification()` (`useDesktopNotifications`), so a throttled background tab misses items and only a project page shows them. Wanted: an api SSE stream of the account's new inbox items; one SharedWorker per browser holds the stream for every tab and shows the notifications; the tabs read inbox changes from it instead of polling. Keep the rules: none while the app is in front, none while push is on, a click opens the item and marks it read. Limits:
  - A SharedWorker runs only while one tab of the app is open. With every tab closed only push (the service worker, `WEB_PUSH_VAPID_*` set) delivers
  - Chrome on Android has no SharedWorker: keep the per-tab notifications as its fallback
  - The api runs several replicas, so the stream learns of new items from every replica, for example through Postgres `LISTEN/NOTIFY`

## Upstream sync

Last merged upstream commit: `c7914b17` (2026-12-08).

- [ ] Merge `upstream/main` regularly: `git fetch upstream && git merge upstream/main`

## Languages

- [x] Vietnamese (`vi`): `apps/web/messages/vi/`, the edition's own text in `ee/messages.vi.ts` (loaded by `loadCloudMessages`), the emails in `packages/mailer/src/templates/texts/vi.ts`, and the date-fns `vi` locale for the calendar
