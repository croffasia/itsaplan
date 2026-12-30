import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { NotificationSettings } from '@/lib/api/endpoints/notificationSettings';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';
import type { TelegramForm } from '../../hooks/useTelegramForm';
import TelegramSettings from './TelegramSettings';

function markup(enabled: boolean) {
  const form = {
    enabled,
    setEnabled: () => {},
    botToken: '',
    setBotToken: () => {},
    settings: { telegram: { enabled, hasBotToken: true } } as NotificationSettings,
  } as unknown as TelegramForm;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
      <TelegramSettings form={form} />
    </NextIntlClientProvider>,
  );
}

it('shows the token field only while Telegram is on', () => {
  assert.match(markup(true), /Bot API token/);
  assert.doesNotMatch(markup(false), /Bot API token/);
});
