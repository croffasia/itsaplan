import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import common from '../../../../../messages/en/common.json';
import settings from '../../../../../messages/en/settings.json';
import SettingsGeneral from './SettingsGeneral';

function render(key: string) {
  const project = {
    project: { key, ref: `ops.${key}`, name: 'Marketing', description: '' },
    viewer: { role: 'owner', teamRole: null, via: 'member' },
    permissions: {},
  } as unknown as ProjectDetail;
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ common, settings }} timeZone="UTC">
        <SettingsGeneral project={project} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return JSDOM.fragment(html).textContent ?? '';
}

it('says a key stored before the key pattern can still be replaced, and where', () => {
  const text = render('7XTR');
  assert.ok(text.includes(settings.general.projectHintOldKey));
  assert.equal(text.includes(settings.general.projectHint), false);
});

it('says a valid key cannot change', () => {
  assert.ok(render('MKT').includes(settings.general.projectHint));
});
