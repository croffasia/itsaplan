import { useContext } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import { ClosedWorkItemsCtx } from '@/context/closedWorkItems';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { documentPath, homeInitiativePath, issuePath, splitProjectRef } from '@/utils/paths';
import AgentRunStateIcon from '@/components/common/agent-runs/AgentRunStateIcon';
import { runIssueKey } from '../utils/runIssueKey';
import { waitsForRunner } from '../utils/waitsForRunner';
import RunnerQueueKindBadge from '../components/RunnerQueueKindBadge';
import RunnerQueueRunPerson from '../components/RunnerQueueRunPerson';
import type { RunFact } from '../types/runFact';

// What the run is: its state and who stopped it, its agent, what set it off, what it works on,
// how it reaches the agent, and its number.
export function useRunFacts(run: RunnerQueueRun): RunFact[] {
  const t = useTranslations('issue.agentRuns');
  const tDocuments = useTranslations('documents');
  const ws = useWorkspaceSlug();
  const issueKey = runIssueKey(run);
  const isClosed = useContext(ClosedWorkItemsCtx).includes(run.projectRef);
  const facts: RunFact[] = [
    [
      'status',
      <>
        <AgentRunStateIcon run={run} className="size-3.5" />
        {waitsForRunner(run) ? t('waitingForRunner') : t(run.executionState)}
      </>,
    ],
  ];
  if (run.canceledBy) {
    facts.push(['canceledBy', <RunnerQueueRunPerson key="canceledBy" {...run.canceledBy} />]);
  }
  facts.push(
    [
      'agent',
      <>
        <RunnerQueueRunPerson
          name={run.agentName}
          image={run.agentImage}
          agentUsername={run.username}
        />
        <RunnerQueueKindBadge kind={run.kind} />
      </>,
    ],
    ['trigger', t(`triggers.${run.trigger}`)],
  );
  if (issueKey && run.sequenceNumber != null) {
    facts.push([
      'workItem',
      isClosed ? (
        issueKey
      ) : (
        <Link
          key="issue"
          href={issuePath(ws, run.projectRef, run.sequenceNumber)}
          target="_blank"
          rel="noopener noreferrer"
          className="underline-offset-2 hover:underline"
        >
          {issueKey}
        </Link>
      ),
    ]);
  } else if (run.document) {
    facts.push([
      'document',
      <Link
        key="document"
        href={documentPath(ws, run.projectRef, run.document.id)}
        target="_blank"
        rel="noopener noreferrer"
        className="underline-offset-2 hover:underline"
      >
        {run.document.title.trim() || tDocuments('untitled')}
      </Link>,
    ]);
  } else if (run.initiative) {
    facts.push([
      'initiative',
      <Link
        key="initiative"
        href={homeInitiativePath(ws, run.initiative.id)}
        target="_blank"
        rel="noopener noreferrer"
        className="underline-offset-2 hover:underline"
      >
        {run.initiative.title}
      </Link>,
    ]);
  } else {
    if (run.scheduleName) facts.push(['schedule', run.scheduleName]);
    facts.push(['project', splitProjectRef(run.projectRef).key]);
  }
  if (run.runnerState) {
    facts.push([
      run.runnerState === 'push' ? 'delivery' : 'runner',
      t(`connection.${run.runnerState}`),
    ]);
  }
  facts.push([
    'run',
    <span key="run" className="tabular-nums">
      #{run.id}
    </span>,
  ]);
  return facts;
}
