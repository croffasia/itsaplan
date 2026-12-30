import type { CredentialCheck, ToolConfig } from '../../types';
import { creds, IG_BASE } from './client';

// Only an Instagram account has media_count, so the Graph API answers error 100 to the id of
// a Page or a person, as it does to an id the token cannot see. A wrong or expired token is
// error 190.
export async function verifyInstagram(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  const { token, igUserId } = creds(credential);
  const url = new URL(`${IG_BASE}/${encodeURIComponent(igUserId)}`);
  url.searchParams.set('fields', 'media_count');
  url.searchParams.set('access_token', token);
  const res = await fetch(url, { signal });
  const body = (await res.json().catch(() => null)) as { error?: { code?: number } } | null;
  const code = body?.error?.code;
  if (code === 190 || code === 100) return 'rejected';
  return res.ok && !body?.error ? 'valid' : 'unavailable';
}
