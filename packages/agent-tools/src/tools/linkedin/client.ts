import { z } from 'zod';
import type { ToolConfig } from '../../types';

export const LI_BASE = 'https://api.linkedin.com';
// LinkedIn turns a version off a year after its release: this one on November 16, 2027.
const LI_VERSION = '202611';

export function authorization(credential: ToolConfig): Record<string, string> {
  return { Authorization: `Bearer ${credential.accessToken}` };
}

export function versionedHeaders(credential: ToolConfig): Record<string, string> {
  return {
    ...authorization(credential),
    'LinkedIn-Version': LI_VERSION,
    'X-Restli-Protocol-Version': '2.0.0',
  };
}

const HINTS: Record<number, string> = {
  401: ' A LinkedIn token works for 60 days. A person has to create a new access token and save it in the LinkedIn credential.',
  426: ' LinkedIn has turned off the version of its API this app uses. The app has to be updated.',
};

export async function apiError(res: Response): Promise<Error> {
  const raw = await res.text();
  let message = raw.slice(0, 300);
  try {
    message = (JSON.parse(raw) as { message?: string }).message ?? message;
  } catch {
    /* non-JSON error page */
  }
  const reason = message ? `: ${message.replace(/\.$/, '')}` : '';
  return new Error(`LinkedIn API error (${res.status})${reason}.${HINTS[res.status] ?? ''}`, {
    cause: res.status,
  });
}

interface LiRequest {
  body?: unknown;
  // The Rest.li method, when the HTTP one does not name it.
  restliMethod?: string;
}

// The keys and values in the path are encoded by the caller, with urnKey.
export async function liRequest(
  credential: ToolConfig,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  { body, restliMethod }: LiRequest = {},
): Promise<Response> {
  const res = await fetch(`${LI_BASE}/rest/${path}`, {
    method,
    headers: {
      ...versionedHeaders(credential),
      ...(restliMethod ? { 'X-RestLi-Method': restliMethod } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw await apiError(res);
  return res;
}

export async function liGet<T>(credential: ToolConfig, path: string): Promise<T> {
  return (await liRequest(credential, 'GET', path)).json() as Promise<T>;
}

export function pageId(credential: ToolConfig): string {
  return String(credential.pageId ?? '').trim();
}

// The products open to everyone only publish. Comments, reading and statistics come with the
// Community Management API, which LinkedIn gives to registered companies.
export function pageUrn(credential: ToolConfig): string {
  const id = pageId(credential);
  if (!id) {
    throw new Error(
      'On LinkedIn, comments, statistics and reading posts work for a company Page only. A person has to fill in the Page ID in the LinkedIn credential.',
    );
  }
  return `urn:li:organization:${id}`;
}

export async function authorUrn(credential: ToolConfig): Promise<string> {
  if (pageId(credential)) return pageUrn(credential);
  const res = await fetch(`${LI_BASE}/v2/userinfo`, { headers: authorization(credential) });
  if (!res.ok) throw await apiError(res);
  const { sub } = (await res.json()) as { sub: string };
  return `urn:li:person:${sub}`;
}

export const postId = z
  .string()
  .regex(/^urn:li:(share|ugcPost):\d+$/, 'A LinkedIn post id looks like urn:li:share:123.')
  .describe('Id of the post, such as "urn:li:share:123" or "urn:li:ugcPost:123".');

// An approved call replays its stored arguments without the schema check, so the id stays
// inside its path segment. Rest.li reads bare parentheses as its own syntax.
export function urnKey(urn: unknown): string {
  return encodeURIComponent(String(urn)).replaceAll('(', '%28').replaceAll(')', '%29');
}

export function isoTime(ms: number | undefined): string | undefined {
  return ms === undefined ? undefined : new Date(ms).toISOString();
}

export function postUrl(id: string): string {
  return `https://www.linkedin.com/feed/update/${id}/`;
}
