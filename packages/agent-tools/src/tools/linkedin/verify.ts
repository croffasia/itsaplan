import type { CredentialCheck, ToolConfig } from '../../types';
import { authorization, LI_BASE, pageId, versionedHeaders } from './client';

// Only an administrator of the Page can look it up, and only by its number. Without a Page the
// author of a post comes from userinfo, which a token without openid and profile cannot read.
export async function verifyLinkedin(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  const id = pageId(credential);
  if (id && !/^\d+$/.test(id)) return 'rejected';
  const res = id
    ? await fetch(`${LI_BASE}/rest/organizations/${id}`, {
        headers: versionedHeaders(credential),
        signal,
      })
    : await fetch(`${LI_BASE}/v2/userinfo`, { headers: authorization(credential), signal });
  const body = (await res.json().catch(() => null)) as { sub?: string; id?: number } | null;
  if (body && [401, 403, 404].includes(res.status)) return 'rejected';
  return res.ok && (body?.sub || body?.id) ? 'valid' : 'unavailable';
}
