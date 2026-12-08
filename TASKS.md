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
- [x] Advanced AI analytics: by person, trigger, schedule, tools, run time (`modules/agent-analytics-extras`, `ee/AgentAnalyticsExtras.tsx`). "By workflow" waits for workflows
- [ ] Self-hosted web search for agents, as edition integrations with a base URL: SearXNG (search) and self-hosted Firecrawl or Crawl4AI (read pages). Private hosts need `SSRF_ALLOWED_HOSTS`
- [x] AI budgets per workspace, team, project (`modules/agent-budgets`, page in `ee/agent-budgets/`). Monthly USD limits from trace costs, enforced through `setRunRefusal`
- [x] AI budgets per person (same module, scope `person`)

## Security

- [ ] SAML or OIDC and SCIM per workspace
- [ ] Audit log

## Requests

- [ ] Requests from outside the team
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

## Upstream sync

Last merged upstream commit: `c7914b17` (2026-12-08).

- [ ] Merge `upstream/main` regularly: `git fetch upstream && git merge upstream/main`

## Languages

- [ ] Vietnamese (`vi`): `apps/web/messages/vi/`, plus the edition's own text in `ee/messages.ts` (`loadCloudMessages`). Steps in `docs/dev/i18n.md`, "How to add a language"
