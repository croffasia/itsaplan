import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import {
  PathnameContext,
  PathParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProjectDetail, ProjectViewer } from '@/lib/api/endpoints/projects';
import { ProjectAccessCtx, ShellCtx, type ShellContext } from '@/context/shellContext';
import common from '../../../../messages/en/common.json';
import RequireFeature from './RequireFeature';

// The links on the page a viewer gets when they open the project's Docs while the section is off.
function links(viewer: ProjectViewer) {
  const project = {
    project: { ref: 'ops.MKT', documentsEnabled: false },
    viewer,
    permissions: {},
  } as unknown as ProjectDetail;
  const html = renderToStaticMarkup(
    <PathParamsContext.Provider
      value={{ workspaceSlug: 'acme', teamRef: 'ops', projectKey: 'MKT' }}
    >
      <PathnameContext.Provider value="/acme/ops/MKT/docs">
        <NextIntlClientProvider locale="en" messages={{ common }} timeZone="UTC">
          <ShellCtx.Provider value={{ project } as ShellContext}>
            <ProjectAccessCtx.Provider value={project}>
              <RequireFeature feature="documents">docs</RequireFeature>
            </ProjectAccessCtx.Provider>
          </ShellCtx.Provider>
        </NextIntlClientProvider>
      </PathnameContext.Provider>
    </PathParamsContext.Provider>,
  );
  return [...JSDOM.fragment(html).querySelectorAll('a')].map((a) => a.getAttribute('href'));
}

it('offers a manager of the team the link to turn a section back on', () => {
  assert.deepEqual(links({ role: 'member', teamRole: 'manager', via: 'team' }), [
    '/acme/ops/MKT/settings/general',
  ]);
});

it('offers a plain member no link to General settings', () => {
  assert.deepEqual(links({ role: 'member', teamRole: 'member', via: 'member' }), []);
});
