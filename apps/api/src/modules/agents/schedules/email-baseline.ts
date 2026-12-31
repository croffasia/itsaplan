import { readInboxCursor, type MailboxCursor } from '@repo/agent-tools';
import { getCredentialSecret } from '../integrations/service';

type EmailBaselineReader = (credentialId: number, teamId: number) => Promise<MailboxCursor | null>;

// Reads the mailbox tip when an email trigger is created or switched to another mailbox so
// messages already present never trigger runs and a message arriving right after create is
// caught on the first poll. Returns null if the mail server cannot be reached so creation is
// never blocked; the worker then baselines on its first tick without queueing old mail.
async function defaultBaselineReader(
  credentialId: number,
  teamId: number,
): Promise<MailboxCursor | null> {
  try {
    const secret = await getCredentialSecret(credentialId, teamId);
    if (!secret) return null;
    return await readInboxCursor(secret.config);
  } catch {
    return null;
  }
}

let reader: EmailBaselineReader = defaultBaselineReader;

// Replaced in tests so API integration tests do not open real IMAP connections.
export function setEmailBaselineReader(next: EmailBaselineReader = defaultBaselineReader): void {
  reader = next;
}

export function readEmailBaseline(
  credentialId: number,
  teamId: number,
): Promise<MailboxCursor | null> {
  return reader(credentialId, teamId);
}
