# Deploy stack

- The deploy composes do not publish the Postgres port.
- `docker-compose.pro.yml` and `docker-compose.coolify-pro.yml` run the published Pro images:
  migrate from `vendor/itsaplan/packages/db/src/migrate.ts`, start the api with `./pro-api`. The
  Helm chart does the same with `values-pro.yaml`, which sets the Pro image repositories and
  `pro: true`. `pro: true` alone selects only the two paths, so the core images fail on it.
- Without `CUSTOM_TOOLS_URL`, the Pro api starts the custom tools runner itself, as the user
  `bun` while it runs as root, once there is an upload to run or build, or at once on the folder
  `CUSTOM_TOOLS_DIR` names. Compose without the `tools` profile and the chart without
  `customTools.enabled` run it so.
- The custom tools runner of its own is the api image started with `./pro-tools`.
  - It reads the tools folder at `/tools` when `CUSTOM_TOOLS_DIR` names it, and the token in
    `CUSTOM_TOOLS_TOKEN`. It gets no other variable of the api.
  - It builds and runs the integrations uploaded in god mode, which the api sends it, in a
    temporary folder of its container.
  - The api reaches it at `CUSTOM_TOOLS_URL` with the same token.
  - `docker-compose.pro.yml` runs it under the `tools` profile, on a network it shares with the
    api only. The one-shot `tools-check` service fails when `COMPOSE_PROFILES` has `tools` and
    the token is empty, and the api depends on it. It does not see `--profile tools`.
  - `docker-compose.coolify-pro.yml` always runs it, with a token Coolify generates.
  - The chart runs it when `pro` and `customTools.enabled` are set.
- Migrations run as a separate step before the apps start:
  - Compose: the one-shot `migrate` service. api, worker and bot wait for it.
  - Helm: the `migrate` init container of the api pods. Worker and bot pods wait in a
    `wait-for-migrations` init container.
  - Both run `migrate.ts` from the api image. The api container sets its own command, which
    replaces the image CMD, so it only starts the server.
- The api image's own CMD also runs the migrations before the server starts. Deploy targets
  with no separate step (Railway, a plain `docker run`) need this.
- Every `migrate.ts` run takes a Postgres advisory lock, so runs that start together apply each
  migration only once.
- When migrations are pending on an existing database, `migrate.ts` runs `pg_dump` into
  `BACKUP_DIR` (default `/backups`) before it applies them. A failed dump stops the run, and no
  migration is applied.
- Migrations run without a dump in three cases: on a new database, with
  `SKIP_PRE_MIGRATION_BACKUP=1`, and through `bun run db:migrate`, which uses drizzle-kit and
  skips `migrate.ts`, so it also takes no lock.
- Where the dump is stored:
  - Compose: the `db-backups` volume, mounted on the `migrate` service only.
  - Helm: the `backups` volume of the api pods. It is an `emptyDir`, lost with the pod, unless
    `api.backups.persistence.enabled` is true.
  - With no volume at `/backups` (Railway, a plain `docker run`): the container filesystem, lost
    with the container.
- Each `migrate.ts` run deletes dumps older than `BACKUP_RETENTION_DAYS` (default 30).
