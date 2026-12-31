import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import issue from '../../../../messages/en/issue.json';
import common from '../../../../messages/en/common.json';
import RunnerQueueRunResult from './RunnerQueueRunResult';

function markup(output: string) {
  const run = { id: 1, executionState: 'success', output } as RunnerQueueRun;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ issue, common }}>
      <RunnerQueueRunResult run={run} />
    </NextIntlClientProvider>,
  );
}

// The api keeps the start of a long answer, unmarked, so an answer of its own that opens with
// an ellipsis is the whole answer.
it('does not call an answer that starts with an ellipsis cut', () => {
  const html = markup('… and then the build passed.');
  assert.match(html, /and then the build passed/);
  assert.doesNotMatch(html, /too long/);
});
