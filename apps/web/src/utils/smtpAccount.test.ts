import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sameSmtpAccount, sameSmtpServer } from './smtpAccount';

const stored = {
  host: 'smtp.example.com',
  port: 587,
  encryption: 'tls',
  username: 'mailer@example.com',
};
const form = {
  host: ' smtp.example.com ',
  port: '587',
  encryption: 'tls',
  username: 'mailer@example.com ',
};

describe('sameSmtpAccount', () => {
  it('holds for the stored server and username, spaces aside', () => {
    assert.equal(sameSmtpAccount(stored, form), true);
    assert.equal(sameSmtpAccount({ ...stored, port: null }, { ...form, port: '' }), true);
  });

  it('ends with another server, port, encryption or username', () => {
    assert.equal(sameSmtpAccount(stored, { ...form, host: 'smtp.other.example' }), false);
    assert.equal(sameSmtpAccount(stored, { ...form, port: '' }), false);
    assert.equal(sameSmtpAccount(stored, { ...form, encryption: 'none' }), false);
    assert.equal(sameSmtpAccount(stored, { ...form, username: '' }), false);
  });
});

describe('sameSmtpServer', () => {
  it('holds for the stored server and ends with another host, port or encryption', () => {
    assert.equal(sameSmtpServer(stored, form), true);
    assert.equal(sameSmtpServer(stored, { ...form, host: 'smtp.other.example' }), false);
    assert.equal(sameSmtpServer(stored, { ...form, port: '25' }), false);
    assert.equal(sameSmtpServer(stored, { ...form, encryption: 'none' }), false);
  });
});
