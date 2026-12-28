import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  PathnameContext,
  PathParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ProjectAccessCtx, ShellCtx, type ShellContext } from '@/context/shellContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import common from '../../../messages/en/common.json';
import views from '../../../messages/en/views.json';
import workItems from '../../../messages/en/workItems.json';
import WorkItemsPage from './WorkItemsPage';

it('says so instead of showing an empty board to a member who cannot see work items', () => {
  const project = {
    project: { id: 1, ref: 'ops.SUP', name: 'Support' },
    viewer: { role: 'member', via: 'member' },
    permissions: { work_items: { read: false } },
    issues: [],
  } as unknown as ProjectDetail;
  const shell = {
    project,
    filteredProject: project,
    views: [],
    editor: { settings: { properties: [] } },
  } as unknown as ShellContext;

  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale="en"
        timeZone="UTC"
        messages={{ common, views, workItems }}
        onError={() => {}}
      >
        <PathnameContext.Provider value="/acme/ops/SUP">
          <PathParamsContext.Provider value={{ teamRef: 'ops', projectKey: 'SUP' }}>
            <ShellCtx.Provider value={shell}>
              <ProjectAccessCtx.Provider value={project}>
                <WorkItemsPage />
              </ProjectAccessCtx.Provider>
            </ShellCtx.Provider>
          </PathParamsContext.Provider>
        </PathnameContext.Provider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );

  assert.match(html, />You do not have access to work items\.</);
});
