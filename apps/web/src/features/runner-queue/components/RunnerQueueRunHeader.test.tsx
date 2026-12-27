import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ClosedWorkItemsCtx } from '@/context/closedWorkItems';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import issue from '../../../../messages/en/issue.json';
import common from '../../../../messages/en/common.json';
import teams from '../../../../messages/en/teams.json';
import { useRunFacts } from '../hooks/useRunFacts';
import RunnerQueueRunHeader from './RunnerQueueRunHeader';

const run = {
  id: 1,
  agentName: 'Runner',
  username: 'runner',
  agentImage: null,
  kind: 'external',
  status: 'success',
  executionState: 'success',
  trigger: 'delegation',
  createdAt: '2026-01-01T00:00:00Z',
  sequenceNumber: 5,
  issueTitle: 'Fix login',
  projectRef: 'ops.SYR',
} as RunnerQueueRun;

function Session() {
  const facts = useRunFacts(run);
  return (
    <>
      <RunnerQueueRunHeader run={run} />
      {facts.map(([name, value]) => (
        <p key={name}>{value}</p>
      ))}
    </>
  );
}

const render = (closedRefs: string[]) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ issue, common, teams }}>
          <RelativeTimeProvider>
            <ClosedWorkItemsCtx.Provider value={closedRefs}>
              <Session />
            </ClosedWorkItemsCtx.Provider>
          </RelativeTimeProvider>
        </NextIntlClientProvider>
      </PathParamsContext.Provider>
    </QueryClientProvider>,
  );

it('names the work item of a session without a link once its project is closed to the reader', () => {
  const links = (markup: string) => markup.split('/acme/ops/issue/SYR-5').length - 1;
  assert.equal(links(render([])), 3);
  const closed = render(['ops.SYR']);
  assert.equal(links(closed), 0);
  assert.match(closed, /SYR-5/);
  assert.match(closed, /Fix login/);
});
