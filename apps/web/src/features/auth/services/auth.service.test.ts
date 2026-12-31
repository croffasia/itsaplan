import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import * as sdk from '@/lib/auth-client';
import { AuthError, EmailNotConfirmedError, authError, sendMagicLink } from './auth.service';

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (target: object, method: string) => { mockRestore: () => void };
};

describe('authError', () => {
  // The form words a refusal by these, since the server's message is English.
  it('keeps the code and the status of the refusal', () => {
    const error = authError({ code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid', status: 401 });
    assert.ok(error instanceof AuthError);
    assert.equal(error.code, 'INVALID_EMAIL_OR_PASSWORD');
    assert.equal(error.status, 401);
    assert.equal(error.message, 'Invalid');
  });

  // The sign-in form offers to send the confirmation link again only when the address
  // is what stopped the sign-in. The api answers 403 for other refusals too.
  it('reports an unconfirmed address', () => {
    const error = authError({
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Confirm your email address before signing in',
      status: 403,
    });
    assert.ok(error instanceof EmailNotConfirmedError);
  });

  it('does not report a deactivated account as unconfirmed', () => {
    const error = authError({
      code: 'ACCOUNT_DEACTIVATED',
      message: 'This account is deactivated',
      status: 403,
    });
    assert.ok(!(error instanceof EmailNotConfirmedError));
  });

  it('does not report a disabled password form as unconfirmed', () => {
    const error = authError({
      code: 'PASSWORD_AUTH_DISABLED',
      message: 'Password sign-in is disabled on this instance',
      status: 403,
    });
    assert.ok(!(error instanceof EmailNotConfirmedError));
  });
});

describe('sendMagicLink', () => {
  // The sign-in screen tells a refused magic link from a refused confirmation link by this
  // mark: both come back with INVALID_TOKEN.
  it('brings a refused link back to the sign-in screen marked as a magic link', async () => {
    const inputs: unknown[] = [];
    const spy = spyOn(sdk, 'signIn');
    Object.assign(sdk.signIn, {
      magicLink: async (input: unknown) => {
        inputs.push(input);
        return { data: { status: true }, error: null };
      },
    });
    try {
      await sendMagicLink('ada@example.test', '/acme');
    } finally {
      spy.mockRestore();
    }

    assert.deepEqual(inputs, [
      {
        email: 'ada@example.test',
        callbackURL: '/acme',
        errorCallbackURL: '/login?via=magic-link',
      },
    ]);
  });
});
