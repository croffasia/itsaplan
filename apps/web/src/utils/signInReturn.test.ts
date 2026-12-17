import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { signInLanding, signInPath } from './signInReturn';

describe('signInLanding', () => {
  it('reads back the page a sign-in link carries', () => {
    const asked = '/acme/-/inbox?notification=5&x=a%20b';
    for (const path of [signInPath('/login', asked), signInPath('/login?expired=1', asked)]) {
      assert.equal(signInLanding(new URL(path, 'http://web.test').searchParams.get('next')), asked);
    }
  });

  it('adds nothing for the start page', () => {
    assert.equal(signInPath('/login', '/'), '/login');
  });

  it('refuses an address outside the app', () => {
    for (const next of [
      null,
      '',
      'acme',
      'https://evil.test/',
      'javascript:alert(1)',
      '//evil.test',
      '/\\evil.test',
      '/\t/evil.test',
      '/.//evil.test',
      '/a/..//evil.test',
    ]) {
      assert.equal(signInLanding(next), '/', String(next));
    }
  });

  it('refuses the sign-in screen', () => {
    assert.equal(signInLanding('/login?expired=1'), '/');
  });
});
