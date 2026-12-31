import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProjectDetail, ProjectViewer } from '@/lib/api/endpoints/projects';
import { ProjectAccessCtx } from '@/context/shellContext';
import common from '../../../../messages/en/common.json';
import settings from '../../../../messages/en/settings.json';
import SettingsFeatures from '../components/general/SettingsFeatures';
import { useFeatureToggles } from './useFeatureToggles';

function Features({ project }: { project: ProjectDetail }) {
  return <SettingsFeatures form={useFeatureToggles(project)} />;
}

// The switches of the General page for a viewer reaching the project with a read-only matrix.
function switches(viewer: ProjectViewer) {
  const project = {
    project: {
      ref: 'ops.MKT',
      documentsEnabled: true,
      availableFeatures: ['documents'],
    },
    viewer,
    permissions: {},
  } as unknown as ProjectDetail;
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ common, settings }} timeZone="UTC">
        <ProjectAccessCtx.Provider value={project}>
          <Features project={project} />
        </ProjectAccessCtx.Provider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return [...JSDOM.fragment(html).querySelectorAll('button[role="switch"]')];
}

it('lets an owner or manager of the team turn the sections on and off', () => {
  for (const teamRole of ['owner', 'manager'] as const) {
    const found = switches({ role: 'member', teamRole, via: 'team' });
    assert.equal(found.length, 1);
    assert.equal(found[0].hasAttribute('disabled'), false, teamRole);
  }
});

it('offers a plain member no switch that changes a section', () => {
  const found = switches({ role: 'member', teamRole: 'member', via: 'member' });
  assert.ok(found.every((button) => button.hasAttribute('disabled')));
});
