import { afterEach, beforeEach, expect, it } from 'bun:test';
import { senderAddress, type EmailConfig } from '../index';

const config: EmailConfig = {
  smtp: {
    enabled: false,
    host: '',
    port: null,
    encryption: 'none',
    username: '',
    password: '',
    timeout: null,
  },
  resend: { enabled: true, apiKey: 're_test' },
};

const names = ['EMAIL_FROM', 'NOTIFICATIONS_EMAIL_FROM'] as const;
let saved: (string | undefined)[];

beforeEach(() => {
  saved = names.map((name) => process.env[name]);
});

afterEach(() => {
  names.forEach((name, i) => {
    if (saved[i] === undefined) delete process.env[name];
    else process.env[name] = saved[i];
  });
});

it('prefers EMAIL_FROM over NOTIFICATIONS_EMAIL_FROM', () => {
  process.env.EMAIL_FROM = 'primary@example.com';
  process.env.NOTIFICATIONS_EMAIL_FROM = 'fallback@example.com';

  expect(senderAddress(config)).toBe('primary@example.com');
});

it('reads NOTIFICATIONS_EMAIL_FROM when EMAIL_FROM is empty', () => {
  process.env.EMAIL_FROM = '';
  process.env.NOTIFICATIONS_EMAIL_FROM = 'fallback@example.com';

  expect(senderAddress(config)).toBe('fallback@example.com');
});

it('has no sender when both variables are empty', () => {
  process.env.EMAIL_FROM = '';
  process.env.NOTIFICATIONS_EMAIL_FROM = '';

  expect(senderAddress(config)).toBeNull();
});
