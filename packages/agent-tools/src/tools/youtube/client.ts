import type { ToolConfig } from '../../types';

// YouTube Data API v3. A credential is an OAuth client of the team's own Google Cloud project
// and a refresh token of the account that owns the channel. An access token lasts about an
// hour, so each tool call exchanges the refresh token for one.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const YT_HOST = 'https://youtube.googleapis.com';

// The one scope every method the tools call accepts.
export const YT_SCOPE = 'youtube.force-ssl';

export class TokenError extends Error {
  constructor(
    message: string,
    // Google refused the client or the refresh token, so retrying will not help.
    readonly refused: boolean,
  ) {
    super(message);
  }
}

export async function accessToken(credential: ToolConfig, signal?: AbortSignal): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: String(credential.clientId ?? ''),
      client_secret: String(credential.clientSecret ?? ''),
      refresh_token: String(credential.refreshToken ?? ''),
      grant_type: 'refresh_token',
    }),
    signal,
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (res.ok && body.access_token) return body.access_token;
  const reason = [body.error, body.error_description].filter(Boolean).join(': ');
  if (body.error === 'invalid_grant') {
    throw new TokenError(
      `Google no longer accepts the refresh token (${reason}). A person has to create a new one and save it in the YouTube credential.`,
      true,
    );
  }
  throw new TokenError(
    `Google sign-in failed (${res.status})${reason ? `: ${reason}` : ''}`,
    Boolean(body.error) && (res.status === 400 || res.status === 401),
  );
}

export class YouTubeError extends Error {
  constructor(
    message: string,
    readonly reason?: string,
  ) {
    super(message);
  }
}

const HINTS: Record<string, string> = {
  quotaExceeded:
    ' Either a daily quota of the Google Cloud project is used up, or it is 0 because the project did not use the YouTube API for 90 days. Searches, video uploads and everything else have a quota each, so the other tools may still work. A person can see it on the Quotas page of the project.',
  insufficientPermissions:
    ' The refresh token was created without a scope this tool needs. A person has to create a new one with every scope the YouTube credential form names.',
};

export async function readAnswer<T>(res: Response): Promise<T> {
  const raw = await res.text();
  let body: { error?: { message?: string; errors?: { reason?: string }[] } } = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const reason = body.error?.errors?.[0]?.reason;
    // YouTube puts links into some messages.
    const message = (body.error?.message || raw.slice(0, 300)).replace(/<\/?a\b[^<>]*>/g, '');
    const hint = HINTS[reason ?? ''] ?? '';
    throw new YouTubeError(
      `YouTube API error (${[res.status, reason].filter(Boolean).join(' ')})${message ? `: ${message}` : ''}${hint}`,
      reason,
    );
  }
  return body as T;
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
// Values left undefined are not sent.
type Query = Record<string, unknown>;

export function ytFetch(
  token: string,
  method: Method,
  address: string,
  query: Query,
  json?: unknown,
): Promise<Response> {
  const url = new URL(address);
  for (const [k, v] of Object.entries(query))
    if (v !== undefined) url.searchParams.set(k, String(v));
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
}

export async function ytRequest<T>(
  token: string,
  method: Method,
  path: string,
  query: Query,
  json?: unknown,
): Promise<T> {
  return readAnswer<T>(await ytFetch(token, method, `${YT_HOST}/youtube/v3/${path}`, query, json));
}
