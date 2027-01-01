import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import whatsNew from '../../../../messages/en/whatsNew.json';
import WhatsNewMigrationReport from './WhatsNewMigrationReport';

it('does not call the moved invites pending, since answered ones move too', () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ whatsNew }} timeZone="UTC">
      <WhatsNewMigrationReport
        report={{
          version: 1,
          teams: [],
          renamed: {},
          merged: { roles: 0, agentTools: 0 },
          movedInvites: 3,
          droppedNotificationSettings: [],
        }}
      />
    </NextIntlClientProvider>,
  );

  assert.match(html, /3 invites moved to the team/);
});
