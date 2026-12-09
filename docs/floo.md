# Deploy on Floo

[Floo](https://getfloo.com) runs production web apps that an agent builds and operates:
hosting, managed Postgres, storage, secrets and logs, all managed through the Floo MCP
server and API. There is no template button. Your agent does the deploy: connect it to
Floo, and it creates the database and the services, sets the variables and runs the
migrations. You supply two hostnames; Floo runs the published images, and Postgres is
managed, so there is no database server to run.

The deploy creates five things: a managed Postgres database, and the api, web, worker
and bot services, each running its image from `ghcr.io/croffasia/itsaplan-pro-<service>`.
Nothing is built: a deploy pulls the `latest` tag, which is the newest published release.
Without a license key the Pro images run as Community. Enter the key in god mode under
**License**.

## 1. A domain of your own is required

Floo assigns each service a hostname of its own, on separate registrable domains. The
browser then treats the api and the web app as separate sites and rejects the session
cookie: sign-in returns 200 and then bounces straight back to the login page. Two
hostnames under one registrable domain, `api.example.com` and `app.example.com`, fix
this, because the cookie is issued on their shared parent.

## 2. Deploy

Connect your agent to the Floo MCP server at `https://api.getfloo.com/mcp`, with your
Floo API key as a Bearer token (the
[Floo MCP guide](https://getfloo.com/docs/guides/mcp) covers the setup), and ask it to
deploy It's a Plan. The agent:

1. Creates a managed Postgres database and takes its `DATABASE_URL`.
2. Creates the api, web, worker and bot services from the published images.
3. Sets the two fields below on the **web** service:

   | Field     | Example                   |
   | --------- | ------------------------- |
   | `API_URL` | `https://api.example.com` |
   | `APP_URL` | `https://app.example.com` |

   Full origins, including `https://`. The api reads both, and web reads `API_URL` at
   startup and hands it to the browser on every render.
4. Sets `DATABASE_URL` on the api, worker and bot services, and generates the secrets:
   `BETTER_AUTH_SECRET` and `APP_ENCRYPTION_KEY` (`openssl rand -base64 32` each), set
   on the api; `APP_ENCRYPTION_KEY` also goes on the worker and the bot, with the same
   value everywhere.
5. Runs the migrations once, before the services start: the api image, run once with
   the command `bun run vendor/itsaplan/packages/db/src/migrate.ts` and the same
   `DATABASE_URL`. It dumps the database first and stops if the dump fails.
6. Starts the services. Run exactly one bot replica: it uses Telegram long polling.

The first account registered becomes the instance admin. SMTP, AI provider keys and the
Telegram bot token are configured in the interface after sign-in, not through environment
variables.

## 3. Attach the hostnames

Point each hostname at its service in Floo, and add the DNS records Floo gives you at
your DNS provider:

| Service | Hostname          | Port |
| ------- | ----------------- | ---- |
| api     | `api.example.com` | 3000 |
| web     | `app.example.com` | 3001 |

Here the hostname is bare, without a scheme, unlike the variables above.

## Changing a hostname later

Edit `API_URL` or `APP_URL` on the web service and redeploy. Both services restart and
serve the new address; no rebuild is involved.

## Updates

Redeploy each service on the newest `latest` image, and run the migration step from
step 5 first: it backs up the database and applies the new migrations before the apps
start against them.

## Notes

Secrets are set as Floo environment variables per service and are not stored in this
repository. Optional variables from `.env.example`, such as the legal document URLs,
the telemetry opt-out and the Web Push keys, go on the services that read them.

Attachments need an S3-compatible store. Set `S3_EXTERNAL_ENDPOINT`, `S3_BUCKET`,
`S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` on the api service, with
`S3_FORCE_PATH_STYLE=false` for a store that serves only virtual-host-style buckets,
such as Cloudflare R2. The region, the path style and the limitations are in
[External S3 storage](self-hosting.md#external-s3-storage).

The api reads the client address from `X-Forwarded-For` for the sign-in rate limit. If
sign-ins are limited as if all clients shared one address, see
[Client IP](self-hosting.md#client-ip) for the `CLIENT_IP_HEADER` and
`TRUSTED_PROXIES` settings.

To run the same stack elsewhere, see [self-hosting.md](self-hosting.md) or
[coolify.md](coolify.md).
