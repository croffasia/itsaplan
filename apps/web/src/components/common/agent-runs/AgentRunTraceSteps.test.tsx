import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { SyncProvider } from '@/context/syncContext';
import { qk } from '@/services/queryKeys';
import issue from '../../../../messages/en/issue.json';
import common from '../../../../messages/en/common.json';
import type { IssueAgentRunTrace, IssueAgentTraceSpan } from '@/lib/api/endpoints/issues';
import AgentRunTraceSteps from './AgentRunTraceSteps';

type Run = Parameters<typeof AgentRunTraceSteps>[0]['run'];
const at = '2026-01-01T00:00:00Z';
const received: Run = { id: 1, kind: 'external', status: 'success', receivedAt: at };

function span(fields: Partial<IssueAgentTraceSpan>): IssueAgentTraceSpan {
  return {
    spanId: '0000000000000001',
    parentSpanId: '0000000000000000',
    name: "chunk: 'text'",
    type: 'model_chunk',
    status: 'success',
    startedAt: at,
    endedAt: at,
    durationMs: 0,
    input: null,
    output: null,
    error: null,
    attributes: { chunkType: 'text' },
    ...fields,
  };
}

const root = span({
  spanId: '0000000000000000',
  parentSpanId: null,
  name: "agent run: 'runner'",
  type: 'agent_run',
  attributes: null,
});

function markup({
  denied = false,
  run = received,
  traced = true,
  spans = [root, span({ output: { text: 'Private trace <script>alert(1)</script>' } })],
}: { denied?: boolean; run?: Run; traced?: boolean; spans?: IssueAgentTraceSpan[] } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const key = [...qk.runTrace(1), null];
  const trace: IssueAgentRunTrace = {
    previousTraceId: null,
    attempt: 1,
    attempts: 1,
    trace: {
      traceId: 't',
      status: 'success',
      startedAt: at,
      endedAt: at,
      sessionUrl: 'codex://threads/0199a213-81c0-7800-8aa1-bbab2a035a53',
      truncated: true,
    },
    spans,
  };
  client.setQueryData(key, traced ? trace : null);
  if (denied)
    client
      .getQueryCache()
      .find({ queryKey: key })!
      .setState({ status: 'error', error: new Error('Access denied') });
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <SyncProvider>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ issue, common }}>
          <AgentRunTraceSteps run={run} />
        </NextIntlClientProvider>
      </SyncProvider>
    </QueryClientProvider>,
  );
  client.clear();
  return html;
}

it('renders the local session link and truncation notice while sanitizing step text', () => {
  const html = markup();
  assert.match(html, /href="codex:\/\/threads\/0199a213-81c0-7800-8aa1-bbab2a035a53"/);
  assert.match(html, /recording limit/);
  assert.match(html, /Private trace/);
  assert.doesNotMatch(html, /<script|alert\(1\)/);
});

it('shows the model wait live and keeps it out of the model call total', () => {
  const wait = span({
    type: 'generic',
    name: 'model-wait',
    status: 'running',
    endedAt: null,
    durationMs: null,
  });
  const live = markup({
    run: { id: 1, kind: 'internal', status: 'pending', receivedAt: null },
    spans: [root, wait],
  });
  assert.match(live, /Waiting for the first token/);
  assert.match(live, /animate-spin/);

  const done = markup({
    spans: [
      root,
      span({ type: 'model_inference', spanId: 'call', durationMs: 8000 }),
      span({ type: 'generic', name: 'model-wait', durationMs: 3500 }),
      span({ type: 'generic', name: 'other', spanId: 'other', durationMs: 4000 }),
    ],
  });
  assert.match(done, /model 8\.0s/);
  assert.match(done, /3\.5s/);
  assert.doesNotMatch(done, /4\.0s|animate-spin/);
});

it('renders reasoning as a step of its own', () => {
  const html = markup({
    spans: [
      root,
      span({
        name: "chunk: 'reasoning'",
        output: { text: 'Check the file first.' },
        attributes: { chunkType: 'reasoning' },
      }),
    ],
  });
  assert.match(html, /Thinking/);
});

it('hides cached steps and session links when access is denied', () => {
  const html = markup({ denied: true });
  assert.match(html, /role="alert"/);
  assert.doesNotMatch(html, /Private trace|codex:\/\/threads/);
});

it('tells a run the agent never received from one its agent sent no steps of', () => {
  const refused = markup({
    run: { id: 1, kind: 'external', status: 'failed', receivedAt: null },
    traced: false,
  });
  assert.match(refused, /did not receive this session/);
  assert.doesNotMatch(refused, /older than the latest version/);
  assert.match(markup({ traced: false }), /older than the latest version/);
  const waiting = { id: 1, kind: 'external', status: 'pending' as const, receivedAt: null };
  assert.match(markup({ run: waiting, traced: false }), /yet/);
  const internal = { id: 1, kind: 'internal', status: 'success' as const, receivedAt: null };
  assert.doesNotMatch(markup({ run: internal, traced: false }), /older than the latest version/);
});

// The trace retention deletes the steps of an old run and keeps the run.
it('does not tell an ended run with no steps that they are not recorded yet', () => {
  const internal = { id: 1, kind: 'internal', status: 'success' as const, receivedAt: null };
  const ended = markup({ run: internal, traced: false });
  assert.doesNotMatch(ended, /yet/);
  assert.match(ended, /trace retention/);
  assert.match(markup({ traced: false }), /trace retention/);
});

// An endpoint agent has no runner to update.
it('does not tell an external agent that sent no steps only to update its runner', () => {
  const html = markup({ traced: false });
  assert.doesNotMatch(html, /update the runner/);
  assert.match(html, /endpoint/);
});
