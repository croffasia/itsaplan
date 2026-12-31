import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { loadMessages } from '@/i18n/messages';
import RolePanel from './RolePanel';

describe('role panel', () => {
  it('opens at the end edge, so a right-to-left page mirrors it', async () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="ar" timeZone="UTC" messages={await loadMessages('ar')}>
        <RolePanel title="Editor" onClose={() => {}}>
          <p>Body</p>
        </RolePanel>
      </NextIntlClientProvider>,
    );
    const panel = html.match(/class="([^"]*flex-col[^"]*)"/)?.[1] ?? '';
    const classes = panel.split(' ');
    assert.ok(classes.includes('ms-auto') && classes.includes('border-s'), panel);
    assert.ok(!classes.includes('ml-auto') && !classes.includes('border-l'), panel);
  });
});
