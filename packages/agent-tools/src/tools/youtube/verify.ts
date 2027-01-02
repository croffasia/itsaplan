import type { CredentialCheck, ToolConfig } from '../../types';
import { accessToken, TokenError } from './client';

// Exchanging the refresh token checks all three fields and spends no quota.
export async function verifyYouTube(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  try {
    await accessToken(credential, signal);
    return 'valid';
  } catch (err) {
    return err instanceof TokenError && err.refused ? 'rejected' : 'unavailable';
  }
}
