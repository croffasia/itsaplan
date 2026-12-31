import { instanceName } from '@repo/auth';
import { getIssueBySequence, updateIssue } from '#modules/issues/service';
import { recordActivity, textSide, type ActivityActor } from '#modules/issues/activity';
import {
  parseIssueIdentifiers,
  parseMagicWords,
  type IssueRef,
  type ParsedMagicWords,
} from './magic-words';
import {
  hasDraftPullRequestLink,
  hasOpenDevelopmentLinks,
  promoteBranchLinksToPullRequest,
  removeBranchLinks,
  removePullRequestLinks,
  updateCheckLinks,
  updatePipelineLinks,
  updatePullRequestLinks,
  upsertBranchLinks,
  upsertPullRequestLinks,
} from './development';
import { hostActor, type DeliveryOrigin, type GitEvent, type PullRequestEvent } from './providers';
import { columnStateTypes, columnsInBoardOrder, firstColumnId, type GitSettings } from './service';
import { postPullRequestLinkback } from './connections-service';
import { issueUrl } from '#modules/teams/ref';
import type { ProjectRow } from '#modules/projects/service';
import { handleIssueComment, handleIssueEvent } from './issue-sync';

// Stores normalized repository events and applies pull request automation:
// - a pull request merged into the repository's default branch moves the issues
//   named by a closing magic word to the configured (or first completed) column;
// - a pull request opened, or a draft marked ready, links every issue it names,
//   and moves the open ones that sit left of the configured column on the board
//   to it, when one is set;
// - a pull request closed without merging is recorded on every issue it names, and moves none.
// Every move goes through updateIssue, so the status activity entry, outgoing
// webhooks, subtask automation, and notifications fire as for a user's move.

const CLOSED_STATE_TYPES = ['completed', 'canceled'];

export type PullRequestOutcome = 'merged' | 'opened' | 'closed' | 'ignored';

const refId = (ref: IssueRef) => `${ref.key}-${ref.sequenceNumber}`;

function uniqueRefs(refs: IssueRef[]): IssueRef[] {
  return [...new Map(refs.map((ref) => [refId(ref), ref])).values()];
}

async function resolveIssues(
  project: { id: number; key: string },
  refs: IssueRef[],
  skipped: number[] = [],
) {
  const projectKey = project.key.toUpperCase();
  // A branch can still name the old number of an issue the body names by its new one.
  const linked = [];
  const seen = new Set(skipped);
  for (const ref of uniqueRefs(refs)) {
    if (ref.key !== projectKey) continue;
    const issue = await getIssueBySequence(project.id, ref.sequenceNumber);
    if (!issue || issue.archivedAt || seen.has(issue.id)) continue;
    seen.add(issue.id);
    linked.push({
      id: issue.id,
      projectId: issue.projectId,
      columnId: issue.columnId,
      sequenceNumber: issue.projectId === project.id ? issue.sequenceNumber : ref.sequenceNumber,
    });
  }
  return linked;
}

export async function handleGitEvent(
  project: ProjectRow,
  settings: GitSettings,
  origin: DeliveryOrigin,
  event: GitEvent,
): Promise<PullRequestOutcome | 'branch' | 'pipeline' | 'check' | 'issue' | 'comment'> {
  if (event.kind === 'issue') return handleIssueEvent(project, origin, event);
  if (event.kind === 'issue_comment') return handleIssueComment(project, origin, event);
  if (event.kind === 'check') {
    await updateCheckLinks(project.id, origin.key, event);
    return 'check';
  }
  if (event.kind === 'pipeline') {
    await updatePipelineLinks(project.id, origin.key, event);
    return 'pipeline';
  }

  if (event.kind === 'branch') {
    if (event.action === 'deleted') {
      await removeBranchLinks(project.id, null, origin.key, event.repo, event.branch);
      return 'branch';
    }
    const branchIssues = await resolveIssues(project, parseIssueIdentifiers(event.branch));
    await upsertBranchLinks(
      branchIssues.map((issue) => issue.id),
      origin.key,
      event,
    );
    return 'branch';
  }

  // Bitbucket reports a draft marked ready as one more update. The stored link still
  // holds the draft flag the pull request had before it.
  const markedReady =
    event.action === 'updated' &&
    event.state === 'open' &&
    !event.draft &&
    (await hasDraftPullRequestLink(project.id, origin.key, event));
  if (!(await updatePullRequestLinks(project.id, origin.key, event))) return 'ignored';
  const refs = parseMagicWords(`${event.title}\n${event.body}`);
  refs.references.push(...parseIssueIdentifiers(event.sourceBranch ?? ''));
  const skippedIssues = await resolveIssues(project, refs.skipped);
  const skippedIds = skippedIssues.map((issue) => issue.id);
  await removePullRequestLinks(skippedIds, origin.key, event);
  if (event.sourceBranch) {
    await removeBranchLinks(project.id, skippedIds, origin.key, event.repo, event.sourceBranch);
  }
  const projectKey = project.key.toUpperCase();
  const uniqueIssues = await resolveIssues(
    project,
    [...refs.closes, ...refs.references],
    skippedIds,
  );
  const promotedIssueIds = await promoteBranchLinksToPullRequest(
    uniqueIssues.map((issue) => issue.id),
    origin.key,
    event,
  );
  const insertedIssueIds = await upsertPullRequestLinks(
    uniqueIssues.map((item) => item.id),
    origin.key,
    event,
  );
  const newIssueIds = [...new Set([...promotedIssueIds, ...insertedIssueIds])];
  if (settings.linkbackComments && newIssueIds.length > 0) {
    const items = uniqueIssues
      .filter((item) => newIssueIds.includes(item.id))
      .map((item) => {
        const identifier = `${projectKey}-${item.sequenceNumber}`;
        const teamPath = `${project.workspaceSlug}/${project.teamRef}`;
        return `- [${identifier}](${issueUrl(teamPath, project.key, item.sequenceNumber)})`;
      });
    try {
      await postPullRequestLinkback(
        project.id,
        origin.key,
        event.repo,
        event.number,
        `Linked to ${items.length === 1 ? 'an issue' : 'issues'} in ${await instanceName()}:\n\n${items.join('\n')}`,
      );
    } catch {
      // Development linking is the primary action. A revoked provider token must
      // not make a verified webhook fail or repeat its issue automation.
    }
  }
  const pullRequest = markedReady ? { ...event, action: 'opened' as const } : event;
  return handlePullRequestEvent(project, settings, origin, pullRequest, refs, skippedIds);
}

async function handlePullRequestEvent(
  project: { id: number; key: string },
  settings: GitSettings,
  origin: DeliveryOrigin,
  event: PullRequestEvent,
  parsed: ParsedMagicWords,
  skippedIds: number[],
): Promise<PullRequestOutcome> {
  const actor: ActivityActor = hostActor(origin.sender, origin);
  const prEntry = (outcome: string) => ({
    action: 'git_pr',
    subject: textSide(outcome),
    // The pull request is not a row of this database: the repository and the number
    // are what identifies it.
    from: { value: `${event.repo}#${event.number}`, repo: event.repo, number: event.number },
    to: textSide(event.url),
  });

  if (event.action === 'merged') {
    if (event.defaultBranch != null && event.targetBranch !== event.defaultBranch) return 'ignored';
    const targetId = await mergeTargetColumnId(project.id, settings);
    if (targetId == null) return 'ignored';
    for (const issue of await resolveIssues(project, parsed.closes, skippedIds)) {
      // An issue moved to another project keeps its pull requests, but the columns
      // configured here are not its columns.
      if (issue.projectId !== project.id) continue;
      // A task may need several pull requests. Wait for all linked work to leave
      // the open state before applying the merge automation, as Linear does.
      if (await hasOpenDevelopmentLinks(issue.id)) continue;
      const stateType = (await columnStateTypes([issue.columnId])).get(issue.columnId);
      if (stateType && CLOSED_STATE_TYPES.includes(stateType)) continue;
      await recordActivity(issue.id, [prEntry('merged')], actor);
      await updateIssue(issue.id, { columnId: targetId }, actor, {
        onlyIfColumnId: issue.columnId,
        skipIfMoveRefused: true,
      });
    }
    return 'merged';
  }

  if (event.action === 'updated') return 'ignored';

  if (event.action === 'opened' && event.draft) return 'ignored';
  const issues = await resolveIssues(project, [...parsed.closes, ...parsed.references], skippedIds);
  if (event.action === 'closed') {
    for (const issue of issues) {
      await recordActivity(issue.id, [prEntry('closed')], actor);
    }
    return 'closed';
  }

  const targetId = await openTargetColumnId(settings);
  for (const issue of issues) {
    await recordActivity(issue.id, [prEntry('opened')], actor);
    if (targetId == null || issue.columnId === targetId || issue.projectId !== project.id) continue;
    const [leftmost] = await columnsInBoardOrder([issue.columnId, targetId]);
    // Only pull open work forward: a closed issue, or one right of the target, stays put.
    // The guard makes that atomic — a user moving the issue between this read
    // and the write wins over the automation.
    if (leftmost?.id === issue.columnId && !CLOSED_STATE_TYPES.includes(leftmost.stateType))
      await updateIssue(issue.id, { columnId: targetId }, actor, {
        onlyIfColumnId: issue.columnId,
        skipIfMoveRefused: true,
      });
  }
  return 'opened';
}

// The configured merge target if it still exists, else the first completed column.
async function mergeTargetColumnId(
  projectId: number,
  settings: GitSettings,
): Promise<number | null> {
  const configured = settings.onMergeColumnId;
  if (configured != null && (await columnStateTypes([configured])).has(configured))
    return configured;
  return firstColumnId(projectId, 'completed');
}

// The configured open target if it still exists; null means the automation is off.
async function openTargetColumnId(settings: GitSettings): Promise<number | null> {
  const configured = settings.onOpenColumnId;
  if (configured != null && (await columnStateTypes([configured])).has(configured))
    return configured;
  return null;
}
