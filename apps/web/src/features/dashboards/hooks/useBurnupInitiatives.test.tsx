import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import { useBurnupInitiatives } from './useBurnupInitiatives';

// A Home dashboard's merged project whose only issue is in initiative 1.
const home = {
  merged: { projects: [] },
  issues: [{ initiative: { id: 1, title: 'Launch', status: 'active' } }],
} as unknown as ProjectDetail;

function Titles({ picked }: { picked: number | null }) {
  const initiatives = useBurnupInitiatives(home, picked);
  return <>{initiatives.map((i) => `[${i.title}]`).join('')}</>;
}

function titles(picked: number | null) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(qk.initiative(7), { id: 7, title: 'Migration' } as Initiative);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Titles picked={picked} />
    </QueryClientProvider>,
  );
  client.clear();
  return html;
}

it('keeps the picked initiative on a Home dashboard after its issues leave the dashboard', () => {
  assert.equal(titles(7), '[Launch][Migration]');
});

it('lists only the initiatives of the issues when the picked one is among them or none is', () => {
  assert.equal(titles(1), '[Launch]');
  assert.equal(titles(null), '[Launch]');
});
