import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import account from '../../../../../messages/en/account.json';
import type { PasskeyRow } from '../../services/passkeys.service';
import AccountSecurityPasskeyItem from './AccountSecurityPasskeyItem';

function item(deviceType: string) {
  const passkey: PasskeyRow = {
    id: 'p1',
    name: 'Laptop',
    createdAt: '2026-12-01T10:00:00.000Z',
    deviceType,
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ account }} timeZone="UTC">
      <AccountSecurityPasskeyItem passkey={passkey} onDelete={() => {}} />
    </NextIntlClientProvider>,
  );
}

describe('AccountSecurityPasskeyItem', () => {
  // The list cannot tell which passkey belongs to the device it is opened on.
  it('marks a passkey that cannot be synced as kept on a single device', () => {
    const html = item('singleDevice');
    assert.ok(html.includes(account.security.singleDevice));
    assert.ok(!html.includes('This device'));
  });

  it('marks nothing on a passkey that syncs', () => {
    assert.ok(!item('multiDevice').includes(account.security.singleDevice));
  });
});
