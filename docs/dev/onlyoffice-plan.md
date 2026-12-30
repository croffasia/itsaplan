# OnlyOffice integration

Chinese version: [onlyoffice-plan.zh-CN.md](./onlyoffice-plan.zh-CN.md).

How It's a Plan connects an existing OnlyOffice Document Server for editing issue
attachments. Markdown Docs stay the default page editor.

## Behaviour

Instance admins configure one Document Server under **god mode** (`/god/onlyoffice`).
Members with work-item edit rights open Word, Excel or PowerPoint attachments in
OnlyOffice and save back into the same attachment row (`publicId` unchanged).

Unset or disabled settings leave preview-only behaviour unchanged.

## Configuration

| Piece | Shape |
| --- | --- |
| UI | `/god/onlyoffice` |
| API | `GET` / `PUT /god/onlyoffice-settings` |
| Storage | Encrypted `app_secret` key `onlyoffice`; responses expose `hasJwtSecret`, never the secret |
| Section gate | `onlyoffice-settings` → `onlyoffice` |
| CSP | Public `GET /onlyoffice-origins`; web proxy allows that origin for `script-src`, `frame-src`, `connect-src` |

Fields:

- `enabled`
- `documentServerUrl` — Document Server origin (no trailing slash)
- `jwtSecret` — shared with Document Server; blank on save keeps the stored value
- `jwtHeader` — HTTP header Document Server uses for JWT; empty means `Authorization` (Bearer). Set this when Document Server uses a custom header (for example `VuethorizationJwt`)
- `callbackBaseUrl` — absolute api origin Document Server uses for download and callback; empty means `API_URL`

## Edit and save flow

1. A member with attachment edit rights opens **Edit in OnlyOffice** on a supported file.
2. `POST /attachments/:publicId/onlyoffice` returns a Document Server config signed with the instance JWT secret.
3. The web app loads `api.js` and opens `DocsAPI.DocEditor`.
4. Document Server downloads `GET /attachments/:publicId/raw` (no session).
5. On save (`status` 2 or 6), Document Server posts to
   `POST /onlyoffice/callback/attachments/:publicId` with a JWT.
6. The api verifies the JWT. `status`, `url` and document `key` must be in that JWT
   (not only in the unsigned JSON body). The signed `key` must start with the path
   `publicId`. The download URL origin must match the configured Document Server.
   The api then replaces attachment content. The response body is capped at 100 MiB
   while streaming.

Download of the saved file does not use `pinnedFetch`: a private LAN Document Server
would fail the SSRF guard. Trust is the origin the administrator set in god mode.

## Limits of this phase

- One Document Server per instance; no team override.
- Issue attachments only (not initiative attachments or Docs tree Office pages).
- No requirement to ship Document Server in Compose.
- Agent tools keep using `view_attachment` on the stored file after save.

## Network checklist

- Browser reaches Document Server.
- Document Server reaches the api for file download and callback.
- JWT secret and header name match on both sides.
- If the api uses a self-signed HTTPS certificate, Document Server must trust it
  (or that host must not reject unauthorized TLS), or `callbackBaseUrl` must point at
  an address Document Server can fetch.

## Licence and contributing

| Question | Answer |
| --- | --- |
| Open source? | Yes. Main repository is [AGPL-3.0](../../LICENSE). `packages/runner` is Apache-2.0. |
| Modify for private self-hosting? | Yes. |
| AGPL network copyleft | If you let others use your modified version over a network, AGPL requires offering them the corresponding source. |
| Pull requests? | Welcome. Prefer a feature issue first for behaviour agreement. |
| CLA | Contributors sign the ICLA on the first merged PR ([CONTRIBUTING.md](../../CONTRIBUTING.md)). |
