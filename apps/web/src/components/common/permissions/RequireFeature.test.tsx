import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import {
  PathnameContext,
  PathParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ProjectAccessCtx, ShellCtx, type ShellContext } from '@/context/shellContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import common from '../../../../messages/en/common.json';
import RequireFeature from './RequireFeature';

// What the project's owner sees on its Cycles page with the section off.
function cyclesOffFor(availableFeatures: string[]) {
  const project = {
    project: { id: 1, ref: 'ops.SUP', name: 'Support', cyclesEnabled: false, availableFeatures },
    viewer: { role: 'owner', teamRole: null, via: 'member' },
    permissions: {},
  } as unknown as ProjectDetail;
  const shell = { project } as unknown as ShellContext;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common }} onError={() => {}}>
      <PathnameContext.Provider value="/acme/ops/SUP/cycles">
        <PathParamsContext.Provider
          value={{ workspaceSlug: 'acme', teamRef: 'ops', projectKey: 'SUP' }}
        >
          <ShellCtx.Provider value={shell}>
            <ProjectAccessCtx.Provider value={project}>
              <RequireFeature feature="cycles">
                <p>cycles</p>
              </RequireFeature>
            </ProjectAccessCtx.Provider>
          </ShellCtx.Provider>
        </PathParamsContext.Provider>
      </PathnameContext.Provider>
    </NextIntlClientProvider>,
  );
}

describe('RequireFeature', () => {
  it('does not send the owner to General settings for a section the workspace cannot use', () => {
    const html = cyclesOffFor(['initiatives']);
    assert.ok(html.includes(common.featureUnavailableHint));
    assert.ok(!html.includes(common.featureOffHint));
    assert.ok(!html.includes(common.openGeneralSettings));
  });

  it('offers the owner General settings for a section they turned off', () => {
    const html = cyclesOffFor(['initiatives', 'cycles']);
    assert.ok(html.includes(common.featureOffHint));
    assert.ok(html.includes(common.openGeneralSettings));
  });
});
