import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import type { AgentRun } from '@/lib/api/endpoints/agents';
import issue from '../../../../../messages/en/issue.json';
import teams from '../../../../../messages/en/teams.json';
import TeamAiAgentRunItem from './TeamAiAgentRunItem';

const run: AgentRun = {
  id: 1,
  status: 'success',
  executionState: 'success',
  trigger: 'approval',
  issueId: null,
  issueIdentifier: null,
  issueTitle: null,
  documentId: null,
  documentTitle: null,
  initiativeId: null,
  initiativeTitle: null,
  prompt: 'Task',
  attempts: 1,
  lastError: null,
  output: null,
  receivedAt: null,
  nextAttemptAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
};

const markup = (trigger: AgentRun['trigger']) =>
  renderToStaticMarkup(
    <NextIntlClientProvider
      locale="en"
      messages={{ issue, teams }}
      timeZone="UTC"
      now={new Date('2026-01-01T00:00:00Z')}
    >
      <RelativeTimeProvider>
        <TeamAiAgentRunItem run={{ ...run, trigger }} external={false} />
      </RelativeTimeProvider>
    </NextIntlClientProvider>,
  );

it('names the run after an approval that has no issue by its trigger', () => {
  const approval = markup('approval');
  assert.match(approval, />Approval</);
  assert.doesNotMatch(approval, new RegExp(teams.agents.scheduledTask));
  assert.match(markup('schedule'), new RegExp(teams.agents.scheduledTask));
});
