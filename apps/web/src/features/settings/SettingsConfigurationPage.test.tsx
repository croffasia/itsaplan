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
import SettingsConfigurationPage from './SettingsConfigurationPage';

function render(edit: boolean, dailyLogLimitMinutes: number | null = 480) {
  const project = {
    project: {
      ref: 'ops.MKT',
      subtasksEnabled: true,
      checklistsEnabled: true,
      pointsEstimateEnabled: true,
      timeEstimateEnabled: false,
      timeLoggingEnabled: true,
      dailyLogLimitMinutes,
      requireClosedChecklists: true,
    },
    viewer: { role: 'member', teamRole: null, via: 'member' },
    permissions: { workflow_config: { read: true, edit } },
  } as unknown as ProjectDetail;
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ common, sections, settings }} timeZone="UTC">
        <ShellCtx.Provider value={{ project } as ShellContext}>
          <ProjectAccessCtx.Provider value={project}>
            <SettingsConfigurationPage />
          </ProjectAccessCtx.Provider>
        </ShellCtx.Provider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return JSDOM.fragment(html);
}

function hasStatus(page: DocumentFragment, text: string) {
  return [...page.querySelectorAll('span')].some(
    (span) => span.querySelector('svg') && span.textContent === text,
  );
}

it('shows a reader the values and who can change them, with no controls', () => {
  const page = render(false);
  assert.equal(page.querySelector('button[role="switch"]'), null);
  assert.equal(page.querySelector('input'), null);
  assert.ok(page.textContent?.includes(settings.configuration.readOnly));
  assert.ok(hasStatus(page, '8 hours'));
  assert.ok(hasStatus(page, settings.configuration.statusOn));
});

it('shows a reader a daily limit that is not set as No limit', () => {
  assert.ok(hasStatus(render(false, null), settings.configuration.noLimit));
});

it('gives someone who may edit the controls and no read-only line', () => {
  const page = render(true);
  assert.ok(page.querySelectorAll('button[role="switch"]').length > 0);
  assert.ok(page.querySelector('input'));
  assert.equal(page.textContent?.includes(settings.configuration.readOnly), false);
});
