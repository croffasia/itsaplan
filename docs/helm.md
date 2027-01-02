# Deploy on Kubernetes (Helm)

The Helm chart in `charts/itsaplan/` deploys the full stack on any Kubernetes 1.24+ cluster. It runs the published
images from GHCR, with built-in PostgreSQL and RustFS that can each be swapped for an external service.

## Prerequisites

- Kubernetes 1.24+
- Helm 3.10+

## Install

Create a values file for the deployment:

```yaml
api:
  env:
    API_URL: "https://api.example.com"
    APP_URL: "https://app.example.com"
    S3_BUCKET: "planner-attachments"

secrets:
  postgresPassword: ""    # openssl rand -hex 32
  betterAuthSecret: ""    # openssl rand -base64 32
  appEncryptionKey: ""    # openssl rand -base64 32
  s3AccessKeyId: "minioadmin"   # the RustFS root user
  s3SecretAccessKey: ""         # openssl rand -base64 32
```

Install the chart:

```bash
helm install itsaplan charts/itsaplan -f values.yaml
```

God mode lists under **Problems** a `betterAuthSecret`, `postgresPassword` or `s3SecretAccessKey`
that holds a value the examples publish, with the steps to replace it.

### Install from the OCI registry

Every release publishes the chart to GHCR, so a clone is optional. The chart version is the release
version, and `appVersion` inside it is the image tag it deploys:

```bash
helm install itsaplan oci://ghcr.io/croffasia/charts/itsaplan --version 1.9.0 -f values.yaml
```

`helm show values oci://ghcr.io/croffasia/charts/itsaplan --version 1.9.0` prints the defaults to start a
values file from. Only released versions are published, so pin `--version` where the deployment has to
stay put: in the values file of a GitOps app spec, or in the install command.

For the Pro edition, pass `charts/itsaplan/values-pro.yaml` before it. Without a valid license
the Pro images run as the core does; the license key is entered in god mode, under **License**.

```bash
helm install itsaplan charts/itsaplan -f charts/itsaplan/values-pro.yaml -f values.yaml
```

Each API pod applies the database migrations in its `migrate` init container before the server starts. With several replicas, one applies them and the others wait on a Postgres advisory lock. Worker and bot pods wait in their own init container until the migrations are applied. The first account registered becomes the instance admin.

## What gets deployed

| Resource          | Kind                        | Condition                             |
|-------------------|-----------------------------|---------------------------------------|
| API (Elysia)      | Deployment + Service        | always                                |
| Web (Next.js)     | Deployment + Service        | always                                |
| Worker            | Deployment                  | always                                |
| Bot (Telegram)    | Deployment                  | `bot.enabled` (default `true`)        |
| PostgreSQL        | StatefulSet + Service + PVC | `postgresql.enabled` (default `true`) |
| RustFS            | Deployment + Service + PVC  | `minio.enabled` (default `true`)      |
| RustFS bucket init | Job (Helm hook)            | `minio.enabled`                       |
| Custom tools runner pod | Deployment + Service + NetworkPolicy | `pro` and `customTools.enabled` |

Ingress, TLS certificates, and a ServiceAccount are available but disabled by default.

## Ingress

The chart routes the API in one of the two modes below. `API_URL` can also be a path on the web's host (see
[Where the api lives](self-hosting.md#where-the-api-lives)), but then the proxy has to remove that path before the
request reaches the api. A standard Ingress has no portable way to do that, so the chart does not template this mode.

### Separate host

The web and API each get their own hostname. Works with any ingress controller.

```yaml
ingress:
  enabled: true
  className: nginx
  host: app.example.com
  tls:
    enabled: true
    secretName: app-tls
  api:
    mode: separate-host
    host: api.example.com
    tls:
      enabled: true
      secretName: api-tls
```

### Traefik entrypoint

The API shares the web hostname but is served on a dedicated Traefik entrypoint (a separate port). Requires Traefik and
the `IngressRoute` CRD.

```yaml
ingress:
  enabled: true
  className: traefik
  host: app.example.com
  tls:
    enabled: true
    secretName: app-tls
  api:
    mode: traefik-entrypoint
    entryPoint: apisecure
    publicPort: 8443
    tls:
      enabled: true
      secretName: app-tls
```

## TLS with cert-manager

```yaml
certificate:
  enabled: true
  issuerName: letsencrypt-prod
  issuerKind: ClusterIssuer
  dnsNames:
    - app.example.com
    - api.example.com
```

The generated secret is named `<release>-itsaplan-tls`. Reference it in
`ingress.tls.secretName` and `ingress.api.tls.secretName`.

## External database

Disable the built-in PostgreSQL and provide a connection string:

```yaml
postgresql:
  enabled: false

externalDatabase:
  url: "postgres://user:password@db.example.com:5432/itsaplan"
```

The migrations create the `pg_trgm` extension. On PostgreSQL 13 and later the owner of the
database may create it. If the user in `externalDatabase.url` may not, a database admin runs
`CREATE EXTENSION pg_trgm;` in that database before the migrations run.

## External S3

Disable the built-in RustFS and point to an external S3-compatible store:

```yaml
minio:
  enabled: false

externalS3:
  endpoint: "https://s3.us-east-1.amazonaws.com"

api:
  env:
    S3_BUCKET: "my-bucket"
    S3_REGION: "us-east-1"
    S3_FORCE_PATH_STYLE: "false"

secrets:
  s3AccessKeyId: "AKIA..."
  s3SecretAccessKey: "..."
```

`S3_FORCE_PATH_STYLE` is `false` for AWS and Cloudflare R2, `true` for RustFS.

### IAM role instead of access keys

On AWS, the pods can reach the bucket through an IAM role instead of static keys. Leave `secrets.s3AccessKeyId` and
`secrets.s3SecretAccessKey` empty: the S3 client then uses the AWS SDK default credential chain, which reads the web
identity token EKS injects for an [IAM role for a service account](https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html)
(IRSA), and also ECS task roles and EC2 instance profiles.

```yaml
serviceAccount:
  create: true
  annotations:
    eks.amazonaws.com/role-arn: "arn:aws:iam::123456789012:role/itsaplan-attachments"

secrets:
  s3AccessKeyId: ""
  s3SecretAccessKey: ""
```

To use a ServiceAccount that already exists, set its name in `serviceAccount.name` and leave
`serviceAccount.create` at `false`.

Set both keys or neither: with only one of them set, uploads fail with an error that says so.

## Custom agent tools

On the Team or Pro plan, the Pro images run agent tools written with
[`@itsaplan/tools`](https://www.npmjs.com/package/@itsaplan/tools). The api pods run the
integrations uploaded in god mode themselves:

- While the api runs as root, as by default, the integrations run as the user `bun` and cannot
  read the api's secrets. With `securityContext.runAsUser` set, they run as the api's user and
  can read them.
- They share the api pod's network, memory and processor, and its service account token. With an
  [IAM role for the service account](#iam-role-instead-of-access-keys), they can read that role's
  token too, and reach the bucket with it: run them in a pod of their own then.

To run them in a runner pod of their own, add to your values:

```yaml
customTools:
  enabled: true
  volume:
    persistentVolumeClaim:
      claimName: itsaplan-tools

secrets:
  customToolsToken: "<openssl rand -hex 32>"
```

- `customTools.volume` is any pod volume source that holds the tools folder. The chart mounts it
  read-only on `/tools`. A ConfigMap holds single-file integrations, one key each.
- Without `customTools.volume`, the runner runs only the integrations uploaded in god mode.
- The runner installs the packages of uploaded sources from the npm registry, so its pod needs
  egress to it.
- With `existingSecret`, put the token in that Secret as `CUSTOM_TOOLS_TOKEN`.
- The runner pod gets only the token from the Secret.
- Its NetworkPolicy admits only the api pods, and lets the runner reach only DNS and public
  addresses, on clusters whose network plugin enforces NetworkPolicy. List the CIDRs of the
  internal services the integrations call in `customTools.networkPolicy.allowedCidrs`, and their
  hosts in `api.env.SSRF_ALLOWED_HOSTS`.

The tools folder, the limits and the troubleshooting are in
[Custom agent tools](https://itsaplan.dev/deploy/custom-tools).

## Secrets in production

By default the chart creates a Kubernetes Secret from `secrets.*` as plaintext `stringData`, so the values end up in
a values file or in the GitOps app spec. For production, create the Secret outside the chart (Sealed Secrets, External
Secrets Operator, `kubectl create secret`, ...) and name it in `existingSecret`:

```yaml
existingSecret: itsaplan-secrets
```

The chart then renders no Secret of its own, every pod and init container reads the named one, and `secrets.*` and
`externalDatabase.url` are ignored. The Secret holds these keys:

| Key                          | When                                                                  |
|------------------------------|-----------------------------------------------------------------------|
| `DATABASE_URL`               | always, e.g. `postgres://itsaplan:<password>@<release>-itsaplan-postgresql:5432/itsaplan` with the built-in PostgreSQL |
| `BETTER_AUTH_SECRET`         | always                                                                |
| `APP_ENCRYPTION_KEY`         | always                                                                |
| `POSTGRES_PASSWORD`          | with the built-in PostgreSQL; the same password as in `DATABASE_URL` |
| `S3_ACCESS_KEY_ID`           | always, except with an [IAM role](#iam-role-instead-of-access-keys); with the built-in RustFS it is also its root user |
| `S3_SECRET_ACCESS_KEY`       | always, except with an [IAM role](#iam-role-instead-of-access-keys); with the built-in RustFS it is also its root password |
| `WEB_PUSH_VAPID_PRIVATE_KEY` | to turn on Web Push                                                   |

The chart cannot see the contents of a Secret it does not render, so changing one does not restart the pods. Restart
them after a rotation (`kubectl rollout restart deployment -l app.kubernetes.io/instance=<release>`), or use a tool
such as Reloader.

## Upgrading

```bash
helm upgrade itsaplan charts/itsaplan -f values.yaml
```

Config and secret changes trigger a rolling restart automatically (the deployments carry a checksum annotation on the
ConfigMap and Secret). With `existingSecret`, a change to that Secret does not; see
[Secrets in production](#secrets-in-production).

A change to `secrets.s3AccessKeyId` or `secrets.s3SecretAccessKey` also restarts RustFS. Attachments
are unavailable until it is ready again.

## Uninstalling

```bash
helm uninstall itsaplan
```

These volume claims of a release named `itsaplan` stay in the namespace, with their data:

| Claim                        | Data                                                            |
|------------------------------|-----------------------------------------------------------------|
| `data-itsaplan-postgresql-0` | the PostgreSQL database                                         |
| `itsaplan-minio`             | the attachments                                                 |
| `itsaplan-api-backups`       | the pre-migration dumps, with `api.backups.persistence.enabled` |

- An install with the same release name and namespace uses them again. Keep the values of `secrets.*`:
  the database holds the PostgreSQL password and data encrypted with `appEncryptionKey`.
- `minio.enabled: false` and `api.backups.persistence.enabled: false` keep their claim too.
- To delete the data, delete the claims with `kubectl delete pvc <claim>`.

## Disabling the Telegram bot

```yaml
bot:
  enabled: false
```

## Values reference

The full list of values with defaults is in [`charts/itsaplan/README.md`](../charts/itsaplan/README.md).

For Docker Compose, see [self-hosting.md](self-hosting.md). For a managed deploy, see
[coolify.md](coolify.md) or [railway.md](railway.md).