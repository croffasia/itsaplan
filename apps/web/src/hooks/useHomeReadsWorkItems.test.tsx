import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { qk } from '@/services/queryKeys';
import { useHomeReadsWorkItems } from './useHomeReadsWorkItems';

function Probe() {
  return String(useHomeReadsWorkItems());
}

function answer(projects: { workspaceSlug: string; canReadWorkItems: boolean }[] | undefined) {
  const client = new QueryClient();
  if (projects) client.setQueryData(qk.projects, projects);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
        <Probe />
      </PathParamsContext.Provider>
    </QueryClientProvider>,
  );
}

it('is false only when every project of the workspace keeps its work items closed', () => {
  const closed = { workspaceSlug: 'acme', canReadWorkItems: false };
  assert.equal(answer([closed, { workspaceSlug: 'other', canReadWorkItems: true }]), 'false');
  assert.equal(answer([closed, { workspaceSlug: 'acme', canReadWorkItems: true }]), 'true');
  assert.equal(answer([]), 'true');
  assert.equal(answer(undefined), 'true');
});
