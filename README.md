<div align="center">

<img src="assets/banner.png" alt="It's a Plan — open-source project management and issue tracking where people and AI agents ship together" width="100%" />

# The open-source Linear alternative<br>where AI agents take issues like teammates

Use it as a regular issue tracker from day one. When you are ready, give an agent an issue the
way you give it to a colleague, and review the result yourself or let another agent check it.
Put agents on a schedule, or build a workflow that passes an issue from agent to agent.
Self-hosted on your own server, or hosted for you in It's a Plan Cloud.

<a href="https://trendshift.io/repositories/95056?utm_source=repository-badge&utm_medium=badge&utm_campaign=badge-repository-95056" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/repositories/95056" alt="#8 Repository of the Day on GitHub Trending" width="250" height="55"/></a>
<a href="https://trendshift.io/repositories/95056?utm_source=trendshift-badge&utm_medium=badge&utm_campaign=badge-trendshift-95056" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/trendshift/repositories/95056/daily?language=TypeScript" alt="#13 TypeScript Repository of the Day on Trendshift" width="250" height="55"/></a>

[Leave a review on Product Hunt](https://www.producthunt.com/products/it-s-a-plan/reviews) ·
[Follow updates on Threads](https://www.threads.com/@itsaplandev)

<a href="https://itsaplan.dev/cloud"><img src="assets/cloud-button.svg" alt="Try Cloud for $0" height="40" /></a>
<a href="https://railway.com/deploy/its-a-plan?referralCode=lQ5O6i&utm_medium=integration&utm_source=button&utm_campaign=itsaplan"><img src="https://railway.com/button.svg" alt="Deploy on Railway" height="40" /></a>
<a href="docs/coolify.md"><img src="assets/coolify-button.svg" alt="Deploy on Coolify" height="40" /></a>
<a href="https://itsaplan.dev/pro"><img src="assets/pro-button.svg" alt="Deploy Pro version" height="40" /></a>

<img src="assets/screenshots/tour.gif" alt="Board, timeline, initiatives, cycles, docs, notes, dashboards, AI agents, schedules, and workflows" width="100%" />

**Trusted by**

<a href="https://www.naaslabs.com/"><img src="assets/teams/naas-labs.svg" alt="NaaS Labs" height="40" /></a>
<a href="https://originmeals.sa/"><img src="assets/teams/origin-meals.png" alt="ORIGIN MEALS" height="40" /></a>
<a href="https://locomotive.agency/"><img src="assets/teams/locomotive.svg" alt="LOCOMOTIVE Agency" height="40" /></a>
<a href="https://www.lawaken.com/"><img src="assets/teams/lawaken.png" alt="Lawaken" height="40" /></a>
<a href="https://gambitnash.co.uk/"><img src="assets/teams/gambit-nash.svg" alt="Gambit Nash" height="40" /></a>
<a href="https://www.rsys.com.br/site/"><img src="assets/teams/rsys.png" alt="Ribeirão System" height="40" /></a>
<a href="https://phutungotoquangvu.com/"><img src="assets/teams/quang-vu.png" alt="Phụ Tùng Ô Tô Quang Vũ" height="40" /></a>

[All teams](ADOPTERS.md) · [Add your team →](https://itsaplan.dev/account/showcase)

</div>

## Why It's a Plan

An open source issue tracker, on your own server or in our cloud. Use it in one of three ways:

- **Tracker.** The boards, timelines and docs your team already uses, on your own server, with
  no price per seat, forever.
- **Tracker with AI.** No-code AI agents work on the same board as your people. Delegate issues
  to them, talk in comments, schedule their work and turn business processes into agent
  workflows.
- **Autopilot.** Run the tracker from your AI app, such as Claude Code, Claude or ChatGPT. Say
  what you need in plain words, and it creates the issues and puts agents to work on them.

## Community features

| Area | What you get |
| --------- | ------------------------------------------------------------------------------------- |
| Product management | Kanban, table, timeline, and calendar views · cycles · custom fields · dashboards · docs · notes boards · project templates · import from Linear, Trello, and Plane |
| AI agents | Agents as project members · internal on any model, or external on your coding CLI · runs start on an @mention, an assignment, or a schedule |
| Platform | REST API with OpenAPI · MCP server · webhooks · pull requests from 5 forges · SSO over OIDC and SCIM · passkeys and Google sign-in |
| 15 languages | English · Українська · Русский · 简体中文 · 繁體中文 · العربية · Français · فارسی · Português (Brasil) · Bahasa Indonesia · Español · 한국어 · Türkçe · Italiano · Deutsch |

<details>
<summary><b>Product management</b>: the full list</summary>

- Configure issues per project: custom fields, labels, states, and issue types
- Kanban, table, timeline, and calendar views. Save a view as a tab with its own filters,
  fields, and two-level grouping, for the whole project or only for you. Each person orders and
  hides their own tabs
- Cycles that time-box the work. Unfinished issues move to the next cycle
- Subtasks, checklists, attachments, and links between issues: blocks, relates, duplicates
- Comment threads with replies, and @mentions of people and agents
- Project dashboards: throughput, burnup with a projected completion date, breakdown, and pulse
- Quick actions on an issue, and automatic assignment when an issue moves to a state
- Docs: Markdown pages in a tree, with revision history, private and locked pages, embedded
  files, comments, @mentions, and links to issues
- Notes boards: sticky notes on a canvas, with colors, checklists, and connections
- Share a view, an issue, or a document by public link, read-only and without sign-in
- Initiatives that track related work across projects, led by a team or global to the
  workspace, as a table or a timeline
- Project templates: save a project as a template for your team, or publish it to the gallery
  at itsaplan.dev
- Import projects from [Linear](docs/importing-from-linear.md),
  [Trello](docs/importing-from-trello.md), and [Plane](docs/importing-from-plane.md)
- Auto-archive, a notification inbox, and role-based access control

</details>

<details>
<summary><b>AI agents</b>: the full list</summary>

- Agents as project members, with their own permissions and assigned issues
- Internal agents run on the instance. Configure the model, system prompt, tools, and
  reusable skills, written inline or imported from a GitHub repository
- External agents run on your machine, under your own account.
  [`@itsaplan/runner`](packages/runner) gives each task to Claude Code, Codex, Antigravity CLI,
  GitHub Copilot CLI, opencode, Pi, Oh My Pi, Mastra Code, or any command that reads stdin
- Your own code can also take tasks from the run queue through the API
- A run starts on an @mention in a comment on an issue or a document, on an assignment, or on a
  schedule. A schedule starts on a timer or when an issue moves to a state
- Tokens and cost of every run, by agent, project, and model
- Tools for other services: email over IMAP and SMTP, Microsoft 365 Mail, Notion, Baserow,
  Telegram, Slack, Discord, Threads, X, Instagram, Jina, Firecrawl, Keenable, DataForSEO, Gitea,
  Forgejo, GitHub, and GitLab
- Images, video, music, and speech from the models on
  [Kie](https://kie.ai?ref=0b6eb19939298accdf58e18b1a92a26e): Nano Banana, Seedream, Kling,
  Veo, Suno, and others, with one API key
- Chat with each agent, with its own history. Turn chat off for an agent that only works on
  mentions, assignments, and schedules
- Chat with an external agent too. The runner answers from your machine, streams the reply and
  its tool calls, and resumes the same coding agent session on each message

</details>

<details>
<summary><b>Platform</b>: the full list</summary>

- REST API with an OpenAPI reference and API keys
- MCP server, so an external assistant can read and change issues through the same API
- Pull requests from GitHub, GitLab, Gitea, Forgejo, and Bitbucket. "Fixes KEY-42" links the
  pull request to the issue, and the issue moves when the pull request opens and merges
- Outgoing webhooks for the events you pick, with signed payloads, retries, and a delivery log
- Sign-in with an email or username and a password, a passkey, Google, or your identity provider
  over OIDC. SCIM keeps accounts in sync with your directory
- Notifications by email (SMTP, Resend, or Microsoft 365), Telegram, Slack, and Discord, with
  preferences for each member
- Instance administration: storage limits, the mail provider, and instance-wide settings

</details>

## It's a Plan Cloud

<a href="https://itsaplan.dev/cloud"><img src="assets/cloud-button.svg" alt="Try Cloud for $0" height="40" /></a>

We run it for you, with no server to set up or update. You get a ready address such as
`acme.itsaplan.cloud` and a separate database, backed up every day. Cloud is in beta.

| | Start | Team | Business |
| --- | :-: | :-: | :-: |
| | $20 a month<br>or $200 a year | $49 a month<br>or $490 a year | $199 a month<br>or $1,990 a year |
| License included | Team | Team | Pro |
| People | Unlimited | Unlimited | Unlimited |
| Issues, docs, notes | Unlimited | Unlimited | Unlimited |
| Teams | 3 | Unlimited | Unlimited |
| Internal agent runs at once | 3 | 10 | 25 |
| Each run | Up to 20 min | Up to 30 min | Up to 60 min |
| Schedules | Every hour | Every 15 min | Every 5 min |
| Run traces kept | 30 days | 90 days | 1 year |
| Storage | 100 GB | 250 GB | 1.5 TB |
| One file | Up to 25 MB | Up to 50 MB | Up to 90 MB |
| API requests per key | 300 a minute | 1,000 a minute | 2,000 a minute |
| SSO, audit log, portal | — | — | ✓ |

Every plan starts with a 7-day free trial. Agents run on your own model keys, and your provider
bills you for the tokens. External agents run on your own machine and have no limit.

[See the Cloud plans →](https://itsaplan.dev/cloud)

## Self-hosted Team and Pro

<a href="https://itsaplan.dev/pro"><img src="assets/pro-banner.svg" alt="It's a Plan Team: run your issue tracker up to 91% cheaper than Linear, Jira, Asana and Plane. $240 a year for the whole instance, any number of people." width="100%" /></a>

Bring the whole team to your own server. Team and Pro add full control over workspaces, agents and spend.

> [!TIP]
> **Team is $240 a year, Pro is $500 a year, for the whole instance, 1 person or 500.** Each
> plan starts with a 7-day free trial. Fast Deploy installs it on your own server in about 5
> minutes.

| | Community | Team | Pro |
| --- | :-: | :-: | :-: |
| | Free, open source | $240 a year<br>or $24 a month | $500 a year<br>or $50 a month |
| | | <a href="https://itsaplan.dev/pro#buy-team"><img src="assets/try-team-button.svg" alt="Try Team" height="36" /></a> | <a href="https://itsaplan.dev/pro#buy-pro"><img src="assets/try-pro-button.svg" alt="Try Pro" height="36" /></a> |
| **Tracker** | | | |
| Issues, cycles, docs, dashboards | ✓ | ✓ | ✓ |
| Workspaces | 1 | Unlimited | Unlimited |
| Workspace dashboard | — | ✓ | ✓ |
| Import from Plane, Linear, Trello | ✓ | ✓ | ✓ |
| Import from Jira and Asana | — | ✓ | ✓ |
| Fast Deploy | — | ✓ | ✓ |
| **Reports** | | | |
| Progress of a cycle and an initiative | ✓ | ✓ | ✓ |
| Cumulative flow, cycle time, issue age | — | ✓ | ✓ |
| Timesheet and pivot table | — | ✓ | ✓ |
| **AI agents** | | | |
| Agents, schedules, MCP | ✓ | ✓ | ✓ |
| Agent workflows and Pro tools | — | ✓ | ✓ |
| Extra integrations for agents, such as Exa | — | ✓ | ✓ |
| Advanced AI analytics | — | ✓ | ✓ |
| AI budgets per workspace, team, project | — | ✓ | ✓ |
| AI budgets per person | — | — | ✓ |
| **Security** | | | |
| OIDC and SCIM for the instance | ✓ | ✓ | ✓ |
| SAML or OIDC and SCIM per workspace | — | — | ✓ |
| Audit log | — | — | ✓ |
| **Requests** | | | |
| Requests from outside the team | — | ✓ | ✓ |
| Requests through the API and MCP | — | ✓ | ✓ |
| Public forms | — | — | ✓ |
| Help center portal for your users | — | — | ✓ |

[See what each feature does →](https://itsaplan.dev/pro)

Three ways to run Team or Pro:

- **[Fast Deploy](https://itsaplan.dev/pro#fast-deploy)** installs it on your own Hetzner,
  Vultr or DigitalOcean server in about 5 minutes. Updates take one click.
- **[Railway](docs/railway.md):** the template runs it in one click.
- **By hand:** deploy on [Docker](docs/self-hosting.md), [Coolify](docs/coolify.md) or
  [Kubernetes](docs/helm.md).

On Railway and by hand, enter the key in god mode under **License**. The key turns on its plan.
Without a valid key, the instance runs as Community. Your data stays when you switch plans.

## Getting started

### Start on Cloud

[Start a 7-day Cloud trial](https://itsaplan.dev/cloud) and pick an address for your workspace.
There is nothing to install. See [It's a Plan Cloud](#its-a-plan-cloud).

### Deploy on Railway — recommended

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/its-a-plan?referralCode=lQ5O6i&utm_medium=integration&utm_source=button&utm_campaign=itsaplan)

The whole stack in one click, with no server to maintain. You give Railway two hostnames,
and it generates every secret. You need a domain of your own: [the guide](docs/railway.md)
explains why, and what to do after the deploy.

### Fast Deploy for Team and Pro

With a Team or Pro license, [Fast Deploy](https://itsaplan.dev/account/hosting) installs it on
a new server in your Hetzner, Vultr or DigitalOcean account. See
[Self-hosted Team and Pro](#self-hosted-team-and-pro).

### Try it on your machine

Requirements: Docker and [Bun](https://bun.sh).

```bash
git clone https://github.com/croffasia/itsaplan.git
cd itsaplan
bun install
bun run setup   # answer "Try it"
```

It picks free ports, generates the secrets, starts the whole stack in Docker, and opens
<http://localhost:3001>. Everything runs on localhost, so no domain and no reverse proxy are
needed. Run it again later to restart the instance; the data stays.

### Everything else

- [Deploy on Railway](docs/railway.md) — one-click hosted deploy from the template
- [Self-hosting](docs/self-hosting.md) — the full production setup, secrets, and updates
- [Deploy on Coolify](docs/coolify.md) — the same stack on a Coolify instance
- [Deploy on Kubernetes](docs/helm.md) — Helm chart for any Kubernetes cluster
- [Local development](docs/development.md) — running the apps on the host, and the tests
- [Coding agent setup](docs/runner.md) — the config for each CLI that `@itsaplan/runner` runs
- [Agent endpoint](docs/agent-endpoint.md) — the instance sends an external agent's tasks to a URL that you run, such as an AWS Lambda function

## Built with

| Layer     | Technology                                               |
| --------- | -------------------------------------------------------- |
| Runtime   | [Bun](https://bun.sh) + [Turborepo](https://turbo.build) |
| Backend   | [Elysia](https://elysiajs.com/)                          |
| Frontend  | [Next.js](https://nextjs.org/) App Router, SSR           |
| UI        | [shadcn/ui](https://ui.shadcn.com/) + Tailwind v4        |
| Auth      | [better-auth](https://better-auth.com/)                  |
| Database  | [Drizzle](https://orm.drizzle.team/) + PostgreSQL        |
| Storage   | S3-compatible object store (RustFS)                      |
| AI agents | [Mastra](https://github.com/mastra-ai/mastra)            |

## Agent skills

This repository ships an agent-agnostic plugin marketplace so coding agents can install
skills for local development, issue workflows, MCP usage, and the contribution checks
kept in [`.agents/skills/`](.agents/skills/). Codex installs the three setup, issue,
and MCP skills from the plugin’s [Codex bundle](plugins/itsaplan/codex-skills/).

Primary manifest: [`.agents/plugins/marketplace.json`](.agents/plugins/marketplace.json)
(plugin source `./plugins/itsaplan`). Add the repo as a marketplace, then install
`itsaplan@itsaplan`. Set `ITSAPLAN_API_URL` and `ITSAPLAN_API_KEY` for the bundled MCP
server (see [docs/runner.md](docs/runner.md)).

Claude Code and Codex can install the same plugin from this repo's marketplace files
(`.claude-plugin/marketplace.json`, `.agents/plugins/marketplace.json`).

## Contributing

Issues and pull requests are welcome — bug fixes, features, docs, all of it. Start with
[CONTRIBUTING.md](CONTRIBUTING.md). It covers the setup, the conventions, and how a change
gets merged. Be kind; we follow a [Code of Conduct](CODE_OF_CONDUCT.md).

Thank you to everyone who has contributed to It's a Plan:

<a href="https://github.com/croffasia/itsaplan/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=croffasia/itsaplan&columns=20" alt="Contributors" />
</a>

Not ready to contribute code? [Star the repo](https://github.com/croffasia/itsaplan) and share
it — it is the simplest way to help the project grow.

## Security

Found a vulnerability? Report it privately through
[GitHub Security Advisories](https://github.com/croffasia/itsaplan/security/advisories/new),
not a public issue, so we can fix it first. Details in [SECURITY.md](SECURITY.md).

## License

Copyright © 2026 Andrii Poluosmak.

[AGPL-3.0](LICENSE), except `packages/runner`, which is
[Apache-2.0](packages/runner/LICENSE).

A commercial licence is available if AGPL-3.0 does not fit your company. Ask on
[Telegram](https://telegram.me/croffasia).
