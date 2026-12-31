import { isIP } from 'node:net';
import { ImapFlow, type FetchQueryObject, type MessageAddressObject } from 'imapflow';
import nodemailer, { type Transporter } from 'nodemailer';
import { microsoftAccessToken, TokenError } from '@repo/mailer';
import { PrivateAddressError, resolvePublicHost, UrlNotAllowedError } from '@repo/net';
import { z } from 'zod';
import type { ToolConfig } from '../../types';

// One mailbox, read over IMAP and sent from over SMTP. The Email integration signs in with
// the address and a password; Microsoft 365 Mail signs in as an app registration the mailbox
// was opened to, and its credential carries the tenantId. Each tool call opens its own
// connection and logs out at the end.

const MICROSOFT_IMAP = 'outlook.office365.com';
const MICROSOFT_SMTP = 'smtp.office365.com';
const TIMEOUT_MS = 30_000;

// A setting that is missing or a sign-in the server refused: retrying will not help.
export class CredentialError extends Error {}

// The names one integration gives the tools: email_search and "Email Search", or
// outlook_search and "Outlook Search". A tool's description names the others by them.
export interface MailNames {
  prefix: string;
  label: string;
}

export function isMicrosoft(credential: ToolConfig): boolean {
  return Boolean(credential.tenantId);
}

export function mailboxAddress(credential: ToolConfig): string {
  const value = String(credential.address ?? '').trim();
  if (!value) throw new CredentialError('No email address configured.');
  return value;
}

async function signIn(
  credential: ToolConfig,
): Promise<{ user: string; pass?: string; accessToken?: string }> {
  const user = mailboxAddress(credential);
  if (!isMicrosoft(credential)) {
    if (!credential.password) throw new CredentialError('No password configured.');
    return { user, pass: String(credential.password) };
  }
  if (!credential.clientId || !credential.clientSecret) {
    throw new CredentialError('The Microsoft 365 client ID or client secret is not configured.');
  }
  try {
    const accessToken = await microsoftAccessToken({
      tenantId: String(credential.tenantId),
      clientId: String(credential.clientId),
      clientSecret: String(credential.clientSecret),
    });
    return { user, accessToken };
  } catch (err) {
    if (err instanceof TokenError && !err.retryable) throw new CredentialError(err.message);
    throw err;
  }
}

// A Microsoft 365 credential holds no servers: Microsoft's own are used.
function server(credential: ToolConfig, kind: 'imap' | 'smtp'): { host: string; port: number } {
  if (kind === 'imap') {
    if (isMicrosoft(credential)) return { host: MICROSOFT_IMAP, port: 993 };
    const host = String(credential.imapHost ?? '').trim();
    if (!host) throw new CredentialError('No IMAP server configured.');
    return { host, port: Number(credential.imapPort) || 993 };
  }
  if (isMicrosoft(credential)) return { host: MICROSOFT_SMTP, port: 587 };
  const host = String(credential.smtpHost ?? '').trim();
  if (!host) {
    throw new CredentialError('Sending is not set up for this mailbox: it has no SMTP server.');
  }
  return { host, port: Number(credential.smtpPort) || 465 };
}

// The connection goes to the address the SSRF guard checked, and TLS verifies the
// certificate against the hostname, so a second DNS answer cannot send it elsewhere. A
// private address stays a UrlNotAllowedError, which the credential check reports as one it
// cannot make; a malformed or unknown name is a setting to fix.
async function pin(host: string): Promise<{ address: string; servername?: string }> {
  try {
    return { address: await resolvePublicHost(host), servername: isIP(host) ? undefined : host };
  } catch (err) {
    if (err instanceof PrivateAddressError) {
      throw new UrlNotAllowedError(
        `The mail server ${host} is on a private network. To reach it, name it in SSRF_ALLOWED_HOSTS on the instance.`,
      );
    }
    if (err instanceof UrlNotAllowedError) {
      throw new CredentialError(`The mail server "${host}" cannot be used: ${err.message}.`);
    }
    throw err;
  }
}

// Port 993 is TLS from the start. Any other port has to upgrade with STARTTLS, so the
// password never crosses the network in clear text. The socket timeout restarts with every byte,
// so only `deadlineMs` ends the session of a server that keeps sending.
export async function withImap<T>(
  credential: ToolConfig,
  run: (client: ImapFlow) => Promise<T>,
  deadlineMs?: number,
): Promise<T> {
  const { host, port } = server(credential, 'imap');
  const target = await pin(host);
  const client = new ImapFlow({
    host: target.address,
    servername: target.servername,
    port,
    secure: port === 993,
    doSTARTTLS: port === 993 ? undefined : true,
    auth: await signIn(credential),
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  // A failed command rejects on its own. Without a listener the error event would throw.
  client.on('error', () => {});
  const deadline = deadlineMs ? setTimeout(() => client.close(), deadlineMs) : undefined;
  try {
    await client.connect();
    return await run(client);
  } catch (err) {
    if ((err as { authenticationFailed?: boolean }).authenticationFailed) {
      const reply = (err as { response?: string }).response;
      throw new CredentialError(`The IMAP server refused the sign-in${reply ? `: ${reply}` : ''}.`);
    }
    throw err;
  } finally {
    if (client.usable) await client.logout().catch(() => client.close());
    else client.close();
    clearTimeout(deadline);
  }
}

// Port 465 is TLS from the start. Any other port has to upgrade with STARTTLS. A refused
// sign-in is a CredentialError.
export async function withSmtp<T>(
  credential: ToolConfig,
  run: (transport: Transporter) => Promise<T>,
): Promise<T> {
  const { host, port } = server(credential, 'smtp');
  const target = await pin(host);
  const login = await signIn(credential);
  const transport = nodemailer.createTransport({
    host: target.address,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    tls: { servername: target.servername },
    auth: login.accessToken
      ? { type: 'OAuth2', user: login.user, accessToken: login.accessToken }
      : { user: login.user, pass: login.pass },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  try {
    return await run(transport);
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    if ((err as { code?: string }).code === 'EAUTH') {
      throw new CredentialError(`The SMTP server refused the sign-in: ${error.message}`);
    }
    throw error;
  } finally {
    transport.close();
  }
}

export function sends(credential: ToolConfig): boolean {
  return isMicrosoft(credential) || Boolean(String(credential.smtpHost ?? '').trim());
}

export function folderOf(input: Record<string, unknown>): string {
  return String(input.folder ?? 'INBOX');
}

export async function fetchMessage(
  client: ImapFlow,
  folder: string,
  uid: number,
  query: FetchQueryObject,
) {
  const message = await client.fetchOne(String(uid), { ...query, uid: true }, { uid: true });
  if (!message) throw new Error(`No message with uid ${uid} in ${folder}.`);
  return message;
}

export function folderInput(names: MailNames) {
  return z
    .string()
    .min(1)
    .optional()
    .describe(`Folder path from ${names.prefix}_list_folders. INBOX by default.`);
}

export function formatAddresses(list: MessageAddressObject[] | undefined): string[] {
  return (list ?? [])
    .filter((a) => a.address)
    .map((a) => (a.name ? `${a.name} <${a.address}>` : String(a.address)));
}
