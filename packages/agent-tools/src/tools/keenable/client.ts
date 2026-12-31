import type { ToolConfig } from '../../types';
import { jsonOrThrow } from '../../http';

export const KEENABLE_BASE = 'https://api.keenable.ai/v1';

export function keenableAuth(credential: ToolConfig): Record<string, string> {
  return credential.apiKey
    ? { 'X-API-Key': String(credential.apiKey) }
    : // The public endpoints answer 400 to a call that does not name its app.
      { 'X-Keenable-Title': 'itsaplan' };
}

// With an API key a call goes to the keyed endpoint. Without one it goes to the public
// endpoint, which is limited per IP address.
export async function keenableRequest(
  credential: ToolConfig,
  endpoint: 'search' | 'fetch',
  body: Record<string, unknown>,
  what: string,
): Promise<unknown> {
  const url = `${KEENABLE_BASE}/${credential.apiKey ? endpoint : `${endpoint}/public`}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      ...keenableAuth(credential),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return jsonOrThrow(res, what);
}
