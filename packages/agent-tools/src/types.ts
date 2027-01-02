import type { z } from 'zod';

// An integration is an external service the app ships code for (Jina, Firecrawl,
// Telegram). It owns a credential (the shared secret its tools authenticate with)
// and exposes one or more tools. The split of the model:
//
//   - credentialSchema — the fields a human configures once per credential (the
//     secret, e.g. a Jina apiKey or a Telegram botToken, plus any non-secret
//     connection setting). A project can hold several credentials per integration.
//   - tools — each tool declares only what the model provides at call time
//     (inputSchema) and how to run it (execute); the credential is passed in.
//
// A configured tool binds one tool to one credential, so different tools of the same
// integration can use different credentials (e.g. two Jina keys). An integration with an
// empty credentialSchema needs no account with an external service (PDF), and its
// configured tools are bound to no credential.

// A field of an integration's credential form. `type` "secret" marks a value stored
// encrypted and masked in the redacted view; other types are stored in plaintext. A
// "url" field decides where the secrets are used: an instance URL, a server address,
// or the mailbox or tenant they sign in to. The api takes a new value only together
// with the secrets, and the form shows it as plain text.
export type ConfigFieldType = 'string' | 'secret' | 'url' | 'number' | 'boolean' | 'headers';

export interface ConfigField {
  key: string;
  label: string;
  type: ConfigFieldType;
  required: boolean;
  placeholder?: string;
  // Markdown, shown behind a "?" by the field's label.
  help?: string;
  // The section of the form the field is listed under.
  group?: string;
}

// A resolved credential: the decrypted field values keyed by field key.
export type ToolConfigValue = string | number | boolean | Record<string, string>;
export type ToolConfig = Record<string, ToolConfigValue>;

// Parsed JSON body from a Graph-family API call (Instagram, Threads). Field shapes
// vary per endpoint, so only the envelope fields the shared client inspects are
// typed; endpoint-specific fields are read by the individual tools off the index
// signature.
export interface GraphApiResponse {
  id?: string;
  error?: { message?: string; error_user_msg?: string };
  [key: string]: unknown;
}

// What a tool changes: the team's data in the service, something people outside the team see,
// or data it removes.
export type ToolEffect = 'write' | 'send' | 'delete';

export interface CustomToolEntry {
  key: string;
  label: string;
  // Left out only for a tool that reads. A team decides by it which calls wait for a person's
  // approval, so a tool that changes anything has to name it.
  effect?: ToolEffect;
  // Shown in the catalog and given to the model as the tool description.
  description: string;
  // The OAuth scopes/permissions the credential's access token must carry for this
  // tool to work, e.g. ["threads_basic", "threads_content_publish"]. Shown in the tool
  // catalog UI so a human knows what the token needs. Omit for tools with no scope
  // requirement (e.g. an API-key integration).
  scopes?: string[];
  // The section the tool is listed under in its integration's catalog. Tools without
  // one are listed first, under no heading.
  group?: string;
  // What the model passes at call time.
  inputSchema: z.ZodTypeAny;
  // Runs the tool with the integration's decrypted credential and the model input.
  execute: (credential: ToolConfig, input: Record<string, unknown>) => Promise<unknown>;
  // execute answers with a ToolFile.
  returnsFile?: boolean;
}

// A file a tool hands back. The api opens it the way it opens an attachment: an image
// reaches the model as the image, a PDF, text or table file as its content.
export interface ToolFile {
  filename: string;
  contentType: string;
  data: Buffer;
}

// What the service said about a credential. "rejected" is a clear refusal of the secret.
// "unavailable" is a check that got no clear answer: an outage, a timeout, a bot wall.
// "unknown" is a credential that cannot be checked from here: the service has no such
// request, or its address is one the SSRF guard keeps the api from.
export type CredentialCheck = 'valid' | 'rejected' | 'unavailable' | 'unknown';

// A brand mark drawn in a 24×24 box: one SVG path and the color it is filled with. A
// mark left without a color takes the text color, which keeps a black mark visible in
// the dark theme.
export interface IntegrationIcon {
  path: string;
  color?: string;
}

// A group of an integration's tools that the add-tool dialog lists as an entry of its own,
// its tools added on the integration's credential like the rest. One integration holds one
// service, and its groups are the parts people pick apart: the platforms of a scraping
// service, the apps of one account.
export interface IntegrationGroup {
  // The `group` its tools carry.
  name: string;
  // What its tools do, in one sentence.
  description?: string;
  // Left out, the entry shows the group's first letters.
  icon?: IntegrationIcon;
}

// 'tool' by default. A 'service' integration has no tools of its own: its credential is
// an address and a key a team's own tools send requests to.
export type IntegrationKind = 'tool' | 'service';

export interface Integration {
  key: string;
  label: string;
  // What the service is and what agents do with it, in one sentence.
  description?: string;
  // The interface shows the label's first letters when it is left out.
  icon?: IntegrationIcon;
  // The service's homepage, linked from the interface.
  website?: string;
  kind?: IntegrationKind;
  credentialSchema: ConfigField[];
  // Its tools also run with no credential, on the service's keyless tier.
  credentialOptional?: boolean;
  // Credentials of this integration must carry a name (stored in integration_credential.label).
  requiresLabel?: boolean;
  tools: CustomToolEntry[];
  // The groups listed apart in the add-tool dialog. A tool of no group named here stays in
  // the integration's own entry.
  groups?: IntegrationGroup[];
  // Listed first in the add-tool dialog, with a star, before the rest by name.
  recommended?: boolean;
  // Asks the service whether it accepts the credential, with one request that spends
  // nothing. Left out when the service offers no such request.
  verify?: (credential: ToolConfig, signal: AbortSignal) => Promise<CredentialCheck>;
}

// The serializable form of a tool, returned in an integration descriptor.
export interface ToolDescriptor {
  key: string;
  label: string;
  description: string;
  // The scopes/permissions the token needs for this tool (see CustomToolEntry.scopes).
  scopes?: string[];
  group?: string;
}

// The serializable form of an integration, returned by the API catalog endpoint so a
// frontend can render the credential form and the tool list.
export interface IntegrationDescriptor {
  key: string;
  label: string;
  description?: string;
  icon?: IntegrationIcon;
  website?: string;
  kind: IntegrationKind;
  credentialSchema: ConfigField[];
  credentialOptional?: boolean;
  requiresLabel?: boolean;
  tools: ToolDescriptor[];
  groups?: IntegrationGroup[];
  recommended?: boolean;
  // Another edition runs it: nothing of it can be added here.
  locked?: boolean;
}

// An integration another edition runs, listed without the code of its tools.
export type IntegrationListing = Omit<IntegrationDescriptor, 'kind' | 'locked'>;
