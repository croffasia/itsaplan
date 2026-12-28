import { toPositiveInt } from '@/lib/utils';

// Whether a form still names what a stored secret was saved with. The API drops the secret for
// anything else, so the form has to ask for it again: the Microsoft 365 client secret for
// another server or encryption, the password also for another username.
export function sameSmtpServer(
  stored: { host: string; port: number | null; encryption: string },
  form: { host: string; port: string; encryption: string },
): boolean {
  return (
    form.host.trim() === stored.host &&
    toPositiveInt(form.port) === stored.port &&
    form.encryption === stored.encryption
  );
}

export function sameSmtpAccount(
  stored: { host: string; port: number | null; encryption: string; username: string },
  form: { host: string; port: string; encryption: string; username: string },
): boolean {
  return sameSmtpServer(stored, form) && form.username.trim() === stored.username;
}
