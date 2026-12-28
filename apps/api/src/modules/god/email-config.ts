import { getEmailSettings, resolveEmailConfig, type InstanceEmailPatch } from '@repo/auth';
import { sameSmtpAccount } from '@repo/mailer';
import { HttpError } from '#shared/lib';

// The provider a patch results in, refused when its SMTP login has no secret: every message of
// the instance would fail, sign-in links included. A server that asks for no login works
// without one, so a provider already sending that way can still be saved.
export async function checkedEmailConfig(patch: InstanceEmailPatch) {
  const [{ smtp: stored }, config] = await Promise.all([
    getEmailSettings(),
    resolveEmailConfig(patch),
  ]);
  const { smtp } = config;
  const microsoft = smtp.auth === 'microsoft365';
  const secret = microsoft ? smtp.oauth?.clientSecret : smtp.password;
  const inUse = stored.enabled && stored.auth === smtp.auth && sameSmtpAccount(stored, smtp);
  if (smtp.enabled && smtp.username && !secret && !inUse) {
    throw new HttpError(
      400,
      microsoft
        ? 'The Microsoft 365 client secret is required'
        : 'SMTP password is required for this username',
    );
  }
  return config;
}
