import type { CredentialCheck, ToolConfig } from '../../types';
import { FB_BASE, pageToken } from './client';

// Only a Page has a category, so Facebook answers error 100 to the token of a person: the
// tools cannot work with it. A wrong or expired token is error 190.
export async function verifyFacebook(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  const url = new URL(`${FB_BASE}/me`);
  url.search = new URLSearchParams({
    fields: 'id,category',
    access_token: pageToken(credential),
  }).toString();
  const res = await fetch(url, { signal });
  const body = (await res.json().catch(() => null)) as { error?: { code?: number } } | null;
  const code = body?.error?.code;
  if (code === 190 || code === 100) return 'rejected';
  return res.ok && body && !body.error ? 'valid' : 'unavailable';
}
