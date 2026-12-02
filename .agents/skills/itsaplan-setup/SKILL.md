---
name: itsaplan-setup
description: Install, develop, deploy, and troubleshoot It's a Plan (croffasia/itsaplan). Use when cloning the repo, running bun setup/dev, self-hosting with Docker/Coolify/Helm/Railway, configuring env secrets, or wiring @itsaplan/runner for an external agent.
---

# It's a Plan — setup

Self-hosted issue tracker: Bun + Turborepo monorepo (`apps/api` Elysia, `apps/web` Next.js,
`apps/worker`, `apps/bot`; packages `@repo/db`, `@repo/auth`, `@repo/crypto`). Website:
https://itsaplan.dev. Docs live under `docs/`. Root `AGENTS.md` and each app's `AGENTS.md` are
binding for code changes. Use Bun only (`bun install`, `bun run`); never npm, yarn, or pnpm.

## Local try / develop

Requirements: Bun 1.3+, Docker, Git.

```bash
git clone https://github.com/croffasia/itsaplan.git
cd itsaplan
bun install
bun run setup   # "Try it" for Docker stack; "Develop" for host apps + Docker Postgres/RustFS
bun run dev     # after Develop: web :3001, api :3000
```

- Root `.env` → api, worker, bot, drizzle. `apps/web/.env` → Next only.
- Secrets (`POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `APP_ENCRYPTION_KEY`, S3 keys) are generated
  by setup while the DB volume is new; changing them later locks the instance out of its data.
- Tests need `.env.test` and a Postgres name containing `test`: `bun run test`. One api test file:
  `cd apps/api && bun test --env-file=../../.env.test <path>`.

Full steps: `docs/development.md`.

## Production deploy

Pick one path and follow its doc end to end:

| Path | Doc |
| --- | --- |
| Docker Compose | `docs/self-hosting.md` |
| Coolify | `docs/coolify.md` |
| Railway | `docs/railway.md` |
| Kubernetes (Helm) | `docs/helm.md` |
| Pro Fast Deploy | https://itsaplan.dev/pro |

Compose needs `API_URL`, `APP_URL`, and the generated secrets. Migrations run as a separate
`migrate` step before apps start (`docs/dev/deploy-stack.md`). Run exactly one `bot` replica
(Telegram long polling). New env vars go in `.env.example` and every compose/Helm surface that
ships config.

## External agent on your machine

1. Create an External AI agent in the project; copy the one-time API key.
2. Enable MCP for the team and project (Settings → MCP Server); it is off by default.
3. Put `.mcp.json` and `itsaplan-runner.json` in the working directory (templates in
   `docs/runner.md` / `packages/runner/README.md`).
4. Start: `npx -y @itsaplan/runner`.

The runner sets `ITSAPLAN_API_KEY` and `ITSAPLAN_RUN_ID` for the coding CLI. Prefer
`/mcp?tools=catalog` when the client loads every tool definition up front.

## Contribution gate

If an AI agent wrote the change, run skills from `.agents/skills/` in order: `tidy`,
`code-review`, `security-audit`. Before push: `bun run format:check && bun run lint && bun run typecheck`.
Never skip the pre-commit hook with `--no-verify`. Conventional commits:
`type(scope): summary` (`feat`, `fix`, `improvement`, …).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Signed out right after login | Production needs HTTPS; `Secure` cookies fail on plain HTTP except localhost |
| MCP tools empty / forbidden | Team and project MCP toggles both on; key is a personal or agent API key |
| Docker build misses a workspace | New package needs `COPY <path>/package.json` in every app Dockerfile that installs deps |
| Auth tables drift | `bun run auth:generate`, then `db:generate` / `db:migrate` |
| Agent offline | Runner process running; `url`/`apiKey` in `itsaplan-runner.json`; MCP enabled |

Prefer reading the linked docs over inventing commands. Do not invent env vars: use
`.env.example`.
