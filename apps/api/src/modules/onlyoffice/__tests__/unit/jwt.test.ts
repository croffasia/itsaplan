import { describe, expect, it } from 'bun:test';
import { readOnlyOfficeToken, signOnlyOfficeJwt, verifyOnlyOfficeJwt } from '../../jwt';

describe('onlyoffice jwt', () => {
  it('round-trips a payload', () => {
    const token = signOnlyOfficeJwt({ status: 2, url: 'http://oo.test/file' }, 'secret');
    expect(verifyOnlyOfficeJwt(token, 'secret')).toEqual({
      status: 2,
      url: 'http://oo.test/file',
    });
  });

  it('rejects a bad signature or secret', () => {
    const token = signOnlyOfficeJwt({ status: 2 }, 'secret');
    expect(verifyOnlyOfficeJwt(token, 'other')).toBeNull();
    expect(verifyOnlyOfficeJwt(token.slice(0, -2) + 'aa', 'secret')).toBeNull();
    expect(verifyOnlyOfficeJwt('not.a.jwt', 'secret')).toBeNull();
  });

  it('reads Authorization Bearer and a custom header', () => {
    const token = signOnlyOfficeJwt({ ok: true }, 'secret');
    expect(
      readOnlyOfficeToken(new Headers({ authorization: `Bearer ${token}` }), ''),
    ).toBe(token);
    expect(
      readOnlyOfficeToken(new Headers({ VuethorizationJwt: token }), 'VuethorizationJwt'),
    ).toBe(token);
    expect(readOnlyOfficeToken(new Headers({ authorization: `Bearer ${token}` }), 'Custom')).toBe(
      token,
    );
    expect(readOnlyOfficeToken(new Headers(), '')).toBeNull();
  });
});
