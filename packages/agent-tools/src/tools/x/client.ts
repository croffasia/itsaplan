import { createHmac, randomBytes } from 'node:crypto';
import type { ToolConfig } from '../../types';
import { timeFilter, toUnixSeconds } from '../time';

// X API v2. A credential is the app's key pair plus the access token pair of one account,
// for OAuth 1.0a: those tokens do not expire, while an OAuth 2.0 user token lasts two hours.
export const X_BASE = 'https://api.x.com/2';

// RFC 3986, which OAuth 1.0a signs with: encodeURIComponent leaves !'()* unencoded.
function pct(s: string): string {
  return encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function compare(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

// The signature covers the method, the address and the query parameters. A JSON or
// multipart body is not signed.
export function authorization(
  credential: ToolConfig,
  method: string,
  url: string,
  params: [string, string][] = [],
  oauth = { nonce: randomBytes(16).toString('hex'), timestamp: Math.floor(Date.now() / 1000) },
): string {
  const fields: Record<string, string> = {
    oauth_consumer_key: String(credential.apiKey ?? ''),
    oauth_nonce: oauth.nonce,
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(oauth.timestamp),
    oauth_token: String(credential.accessToken ?? ''),
    oauth_version: '1.0',
  };
  const pairs = [...params, ...Object.entries(fields)].map(([k, v]) => [pct(k), pct(v)]);
  pairs.sort(([ak, av], [bk, bv]) => compare(ak, bk) || compare(av, bv));
  const base = [method, pct(url), pct(pairs.map(([k, v]) => `${k}=${v}`).join('&'))].join('&');
  const key = `${pct(String(credential.apiKeySecret ?? ''))}&${pct(String(credential.accessTokenSecret ?? ''))}`;
  const signature = createHmac('sha1', key).update(base).digest('base64');
  return `OAuth ${Object.entries({ ...fields, oauth_signature: signature })
    .map(([k, v]) => `${k}="${pct(v)}"`)
    .join(', ')}`;
}

type XProblem = { title?: string; detail?: string; message?: string };

export interface XResponse<T = unknown> {
  data?: T;
  includes?: unknown;
  meta?: Record<string, unknown>;
  errors?: XProblem[];
}

// A lookup of a missing or deleted post answers 200 with errors and no data, so that is
// a failure too.
export async function xRequest<T = unknown>(
  credential: ToolConfig,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  opts: {
    query?: Record<string, string | number | undefined>;
    json?: unknown;
    form?: FormData;
  } = {},
): Promise<XResponse<T>> {
  const url = `${X_BASE}/${path}`;
  const params = Object.entries(opts.query ?? {})
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]): [string, string] => [k, String(v)]);
  const query = params.map(([k, v]) => `${pct(k)}=${pct(v)}`).join('&');
  const headers: Record<string, string> = {
    Authorization: authorization(credential, method, url, params),
  };
  let body: string | FormData | undefined = opts.form;
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.json);
  }
  const res = await fetch(query ? `${url}?${query}` : url, { method, headers, body });
  const raw = await res.text();
  let parsed: XResponse<T> & XProblem = {};
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    /* non-JSON error page */
  }
  let problem: XProblem | undefined;
  if (!res.ok) problem = parsed.errors?.[0] ?? parsed;
  else if (parsed.data === undefined) problem = parsed.errors?.[0];
  if (problem) {
    const msg = problem.detail || problem.message || problem.title || raw.slice(0, 300);
    throw new Error(`X API error (${res.status})${msg ? `: ${msg}` : ''}`);
  }
  return parsed;
}

export async function myId(credential: ToolConfig): Promise<string> {
  const body = await xRequest<{ id: string }>(credential, 'GET', 'users/me');
  return String(body.data?.id);
}

// The author is expanded so a result names who wrote each post.
export const POST_QUERY = {
  'post.fields': 'created_at,conversation_id,public_metrics',
  expansions: 'author_id',
  'user.fields': 'username,name',
};

export const USER_FIELDS =
  'description,location,url,created_at,verified,public_metrics,profile_image_url';

export function page(body: XResponse) {
  return { data: body.data ?? [], includes: body.includes ?? null, meta: body.meta ?? null };
}

export function usernamePath(username: unknown): string {
  return `users/by/username/${encodeURIComponent(String(username).replace(/^@/, ''))}`;
}

// A second describe() replaces the first, so each field gets its whole text here.
export function timeInput(meaning: string) {
  return timeFilter
    .optional()
    .describe(`${meaning} A date like "2026-06-14", an ISO time, or a unix timestamp in seconds.`);
}

// X takes RFC 3339 times without milliseconds.
export function isoTime(v: unknown): string | undefined {
  const s = toUnixSeconds(v as number | string | undefined);
  return s === undefined ? undefined : new Date(s * 1000).toISOString().replace('.000Z', 'Z');
}
