import { UrlNotAllowedError } from '@repo/net';
import type { CredentialCheck, ToolConfig } from '../../types';
import { CredentialError, sends, withImap, withSmtp } from './client';

// Signs in to IMAP, which every tool reads over, and to SMTP when the mailbox sends. The
// two run at once to stay inside the time the check is given.
async function signInToServers(credential: ToolConfig): Promise<void> {
  await Promise.all([
    withImap(credential, async () => undefined),
    sends(credential) ? withSmtp(credential, (transport) => transport.verify()) : undefined,
  ]);
}

export async function verifyEmail(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  try {
    // Neither client takes a signal, so the check stops waiting at the deadline instead.
    await Promise.race([
      signInToServers(credential),
      new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
    ]);
    return 'valid';
  } catch (err) {
    if (err instanceof UrlNotAllowedError) throw err;
    return err instanceof CredentialError ? 'rejected' : 'unavailable';
  }
}
