import type { CredentialCheck, ToolConfig } from '../../types';
import { X_BASE, authorization } from './client';

// X bills every request, and reading the account the token belongs to is the cheapest one.
export async function verifyX(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  const url = `${X_BASE}/users/me`;
  const res = await fetch(url, {
    headers: { Authorization: authorization(credential, 'GET', url) },
    signal,
  });
  if (res.status === 401) return 'rejected';
  return res.ok ? 'valid' : 'unavailable';
}
