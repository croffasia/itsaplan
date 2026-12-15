# Deploy on Coolify

[Coolify](https://coolify.io) runs the stack from the Docker images published to GHCR on each
release and generates the secrets itself. Nothing is built on your server, so the setup is a
pasted compose file and two domains.

## 1. Create the service

**New Resource → Docker Compose Empty**, then pick the server to deploy on.

Paste the whole of one file into **Docker Compose file** and press **Save**:

| Edition             | File                                                                       |
| ------------------- | -------------------------------------------------------------------------- |
| Pro (recommended)   | [`docker-compose.coolify-pro.yml`](../docker-compose.coolify-pro.yml)       |
| Community           | [`docker-compose.coolify-images.yml`](../docker-compose.coolify-images.yml) |

Without a license key the Pro images run as Community does. To unlock the Pro features later,
enter the key in god mode, under **License**. The stack stays the same, with no move to
another compose file.

## 2. Set the domains

The stack serves two origins: the api and the web app. Coolify generates a domain for each on
the first deploy. To use your own, edit the domain of the `api` and the `web` service:

| Service | Example                    |
| ------- | -------------------------- |
| api     | `https://api.example.com`  |
| web     | `https://plan.example.com` |

Coolify turns those into `SERVICE_URL_API` and `SERVICE_URL_WEB`, which the compose file
reads as the api's `API_URL` / `APP_URL` and as the api origin web hands to the browser.
Changing a domain later takes a redeploy, which is how Coolify applies an environment change.

## 3. Deploy

Press **Deploy**. Postgres, RustFS, api, worker, bot, and web come up together; the
one-shot `migrate` service applies the migrations first, and api, worker and bot start once
it exits. The first account registered becomes the instance admin.

Secrets (database password, auth secret, encryption key, worker token, object store credentials)
are generated on the first deploy and stay stable across later ones — nothing to fill in by
hand. Optional variables from `.env.example` — legal document URLs, telemetry opt-out,
worker tuning — go in **Environment Variables**.

## Custom agent tools

On the Team or Pro plan, the `tools` service of the Pro stack runs agent tools written with
[`@itsaplan/tools`](https://www.npmjs.com/package/@itsaplan/tools). It holds none of the api's
secrets. Coolify generates the token the api and the service share. The service shares the
stack's network, so an integration reaches the database and the object store, though without
their passwords.

1. In god mode, open **Custom AI tools** and add the integrations in one of two ways:
   - Click **Upload**, pick a zip of their sources, then click **Turn on** for each.
   - Put their builds in the `custom-tools` volume of the `tools` service, then click
     **Reload**. To keep them in a folder of the server, add a Directory Mount on `/tools` under
     the service's **Storages**.
2. Each integration is listed as Offered.

The runner installs the packages of uploaded sources from the npm registry, so the `tools`
service needs to reach it.

The tools folder, the limits and the troubleshooting are in
[Custom agent tools](https://itsaplan.dev/deploy/custom-tools).

## External S3 storage

The service stores attachments in the bundled RustFS unless `S3_EXTERNAL_ENDPOINT` is set. To
use an external S3-compatible store, set these in **Environment Variables**, then press
**Redeploy**:

- `S3_EXTERNAL_ENDPOINT`: URL of the store
- `S3_BUCKET`: name of a bucket created in the store
- `SERVICE_USER_MINIO` and `SERVICE_PASSWORD_MINIO`: the access key of the store

The region, the path style and the limitations are in
[External S3 storage](self-hosting.md#external-s3-storage).

## Upgrade

Press **Redeploy**. Coolify pulls the newest images, and the `migrate` service backs up the
database into the `db-backups` volume and applies the new migrations before the apps start.

## Build from source

Use this to run a branch instead of a release. The server builds the images itself, which
takes longer and needs more memory than pulling them.

1. **New Resource → Public Repository**, then pick the server. Enter
   `https://github.com/croffasia/itsaplan.git` and press **Check repository**.
2. Set **Build Pack** to `Docker Compose`, **Base Directory** to `/`, and **Docker Compose
   Location** to `/docker-compose.coolify.yml`, then press **Continue**.
3. In **Configuration → Git Source**, set **Branch**, leave **Commit SHA** as `HEAD`, and press
   **Save**:

   | Branch    | What you get                                                                                       |
   | --------- | -------------------------------------------------------------------------------------------------- |
   | `release` | released versions only. A mirror branch the release workflow moves to each published release.     |
   | `main`    | the latest features, the moment they merge. Expect breaking changes between releases.              |

4. Set the domains in **Configuration → General**. Here each field needs the container port
   after the host: **Domains for api** `https://api.example.com:3000`, **Domains for web**
   `https://plan.example.com:3001`. Then press **Deploy**.

To keep a Public Repository resource and pull the published images instead of building, set
**Custom build command** in **Configuration → General** to `docker compose pull` and redeploy.

To run the same stack outside Coolify, see [self-hosting.md](self-hosting.md) or
[railway.md](railway.md).
