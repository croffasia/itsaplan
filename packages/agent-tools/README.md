# @repo/agent-tools

Custom tools for AI agents: external services (Jina, Firecrawl, Telegram) an agent
can call at runtime. Each service is an _integration_ that owns a credential and
exposes one or more _tools_.

## Model

- **Integration**: an external service. Holds a `credentialSchema` (the fields a
  human fills once per credential, such as an API key) and a list of tools.
- **Tool**: one callable action. Declares an `inputSchema` (what the model passes at
  call time) and an `execute` that runs it with the decrypted credential.

A team can store several credentials per integration, and a configured tool binds
one tool to one credential. That way two Jina keys can back two copies of the same
tool.

## Add a tool to an existing integration

You only touch that integration's folder.

1. Create `src/tools/<integration>/<action>.ts`:

   ```ts
   import { z } from "zod";
   import type { CustomToolEntry } from "../../types";
   import { jsonOrThrow } from "../../http";

   export const telegramFoo: CustomToolEntry = {
     key: "telegram_foo",          // unique across ALL integrations
     label: "Telegram Foo",
     effect: "send",               // or "write", "delete"; left out only for a tool that reads
     description: "What the tool does. Passed to the model verbatim.",
     inputSchema: z.object({
       text: z.string().min(1).describe("Field docs help the model."),
     }),
     execute: async (credential, input) => {
       const res = await fetch("https://api.telegram.org/...", { ... });
       return await jsonOrThrow(res, "Telegram foo");
     },
   };
   ```

2. Add it to the `tools` array in `src/tools/<integration>/index.ts`.

That's it. The registry indexes it, the API catalog exposes it, and the runtime
resolves it.

## Add a new integration

1. Create `src/tools/<name>/`:
   - one file per tool (`CustomToolEntry`, as above);
   - `index.ts` exporting the `Integration`:

     ```ts
     import type { Integration } from '../../types';
     import { myToolA } from './a';

     export const myService: Integration = {
       key: 'my_service',
       label: 'My Service',
       credentialSchema: [{ key: 'apiKey', label: 'API key', type: 'secret', required: true }],
       tools: [myToolA],
     };
     ```

   Optional fields of the `Integration`:
   - `description`: what the service is and what agents do with it, in one sentence.
   - `kind`: `"service"` for an integration with no tools of its own, whose credential is an
     address and a key that a team's own tools send requests to. `"tool"` by default.
   - `icon`: the brand mark in `icon.ts`, one SVG path in a 24×24 box and its fill
     color. Leave the color out for a black mark, so it follows the text color.
     Without an icon the interface shows the label's first letters.
   - `website`: the service's homepage, linked from the interface.
   - `verify`: asks the service whether it accepts a credential before it is saved, in
     `verify.ts`. Use the cheapest request: one that spends nothing where the service has
     one. Answer `rejected` only for a refusal the API itself sends (a bot wall answers 403
     with a page). Answer `unavailable` for anything else that is not a success. Call an
     address that comes from the credential through `pinnedFetch` from `@repo/net`. Without
     `verify` the credential is saved unchecked.
   - `credentialOptional`: its tools also run with no credential, on the service's
     keyless tier.
   - `groups`: groups of its tools, named as the tools' `group`, that the add-tool dialog
     folds under the integration's row, each with a description and an icon. Their tools
     are added on the integration's one credential, as for a service that reads many
     platforms on one key.
   - `recommended`: lists it first in its section of the add-tool dialog, with a star.
   - `help` on a credential field: markdown shown behind a "?" by the field's label.
   - `group` on a credential field: the section of the form the field is listed under.

2. Register it in `src/registry.ts`. This is the one manual step: import the
   integration and add it to the `INTEGRATIONS` array.

Everything downstream reads from that array: the tool index, the
`integrationDescriptors()` catalog for the UI, and `coerceConfig`/`redactConfig`. No
other file needs editing.

## Integrations from outside this package

A build that extends the api adds integrations of its own at startup with
`setExtraIntegrations([...])`. They join the core's in the tool index and the catalog.
Each call replaces the previous ones, and a call without an argument removes them. A
key that is already taken throws. A configured tool whose integration is removed stays
stored, and the runtime skips it.

## An integration another edition runs

An integration whose code another edition of the app holds is listed here alone: its
folder under `tools/` exports an `IntegrationListing` (what the integration is, its
credential fields and its tools, with no `inputSchema` or `execute`), and
`LOCKED_INTEGRATIONS` in `src/registry.ts` lists it. The catalog shows it `locked: true`,
last; `getTool` and `getIntegration` do not know it, so no credential or configured tool
of it can be added and no agent gets one. `getLockedTool` names a configured tool kept from
a time it ran.

That edition builds the integration on `lockedListing(key)`, adding each tool's
`inputSchema` and `execute`, and adds it with `setExtraIntegrations`. The integration then
takes the listing's place. Its names and descriptions stay in the listing.

## An integration without a credential

An integration whose tools need no account with an external service (PDF downloads
the file and parses it in the api process) declares `credentialSchema: []`. Its tools are configured without a
credential, its `execute` receives `{}`, and the API refuses to store a credential for
it.

## Rules

- **A tool `key` is unique across all integrations.** The tool index is a flat map by
  key; a duplicate throws when `registry.ts` loads or when `setExtraIntegrations` adds it.
- **Mark secrets `type: "secret"`** in `credentialSchema`. Non-secret fields are
  stored in plaintext and shown unredacted in the list UI.
- **Throw a clear `Error` on failure.** The runtime catches it and returns
  `{ error: message }` to the model instead of aborting the run, so that message is
  the model's only signal. Use `jsonOrThrow` from `http.ts` for a plain JSON API. A client that
  calls an address from the credential through `pinnedFetch`, or a service that reports errors in
  a 200 body, reads its errors itself.
- **`execute` receives the decrypted credential**, keyed by `credentialSchema` field
  key. Read config values off it; the model never sees the secret.
- **An id from the model that goes into the request path accepts only the service's id
  form** (`discordId`, `igId`, `threadsId`). Otherwise a value such as `me` or
  `1?method=delete` reaches another endpoint with the credential's token. Encoding the
  segment with `encodeURIComponent` only keeps a value out of the query string and fragment:
  `me` and `..` still pass.

## Config field types

`string`, `secret`, `url`, `number`, `boolean`. `coerceConfig` validates and coerces
submitted values against the schema; a missing required field returns a 400.
