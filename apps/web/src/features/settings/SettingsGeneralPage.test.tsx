import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { ProjectAccessCtx, ShellCtx, type ShellContext } from '@/context/shellContext';
import common from '../../../messages/en/common.json';
import sections from '../../../messages/en/sections.json';
import settings from '../../../messages/en/settings.json';
import SettingsGeneralPage from './SettingsGeneralPage';

function render(role: 'owner' | 'member') {
  const project = {
    project: {
      key: 'MKT',
      ref: 'ops.MKT',
      name: 'Marketing',
      description: '',
      documentsEnabled: true,
      cyclesEnabled: false,
      availableFeatures: ['documents', 'cycles'],
    },
    viewer: { role, teamRole: null, via: 'member' },
    permissions: { danger_zone: { read: true } },
  } as unknown as ProjectDetail;
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ common, sections, settings }} timeZone="UTC">
        <ShellCtx.Provider value={{ project } as ShellContext}>
          <ProjectAccessCtx.Provider value={project}>
            <SettingsGeneralPage />
          </ProjectAccessCtx.Provider>
        </ShellCtx.Provider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return JSDOM.fragment(html);
}

it('shows a reader the key and each section as values, and who can change the sections', () => {
  const page = render('member');
  assert.equal(page.querySelector('button[role="switch"]'), null);
  assert.equal(page.querySelector('input'), null);
  const text = page.textContent ?? '';
  assert.ok(text.includes('MKT'));
  const values = [...page.querySelectorAll('span')].map((span) => span.textContent);
  assert.ok(values.includes(settings.general.statusOn));
  assert.ok(values.includes(settings.general.statusOff));
  assert.ok(text.includes(settings.general.featuresAdminOnly));
});

it('gives an owner the section switches and no read-only line', () => {
  const page = render('owner');
  assert.equal(page.querySelectorAll('button[role="switch"]').length, 2);
  assert.equal(page.textContent?.includes(settings.general.featuresAdminOnly), false);
});
