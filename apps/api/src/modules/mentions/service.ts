import { db, projectDocument, projectDocumentMember, user } from '@repo/db';
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { documentVisibleTo } from '#modules/documents/access';
import { spaceReaderIds, type DocumentSpace } from '#modules/documents/space';
import { HttpError } from '#shared/lib';
import { hasPermission } from '#shared/permissions';
import type { MentionedUsers } from '#shared/mentions';
import { listAssigneeCandidates, listMemberContexts } from '#modules/members/service';
import { isAgentUser, listMentionTriggerAgents } from '#modules/agents/core/service';
import { enqueueAgentRun } from '#modules/agents/core/run-queue';

// Who a mention reaches, for every text that takes one. The fan-out of a comment or a
// text and the "@" menu both read mentionReach, so the menu offers exactly the people
// and agents a mention would reach.
//
// A comment addresses someone: a member is notified, and an agent that answers mentions
// is given a run. The text of an issue or a document names members for them to read
// it, so it reaches no agent. In a project's document a member must be able to read
// documents, and an agent also to comment on them, which its answer takes. A page of a team
// or of the workspace reaches the people who read its space. A private document reaches only
// its owner and the members it is shared with.

export type MentionPlace = 'comment' | 'text';

export type MentionTarget =
  | { on: 'issue'; place: MentionPlace }
  | { on: 'document'; documentId: number; place: MentionPlace };

export interface MentionReach {
  memberIds: string[];
  agents: { id: number; userId: string }[];
}

// The page's space and who a private page is open to; null for a missing page.
async function documentAudience(documentId: number) {
  const [document] = await db
    .select({
      workspaceId: projectDocument.workspaceId,
      teamId: projectDocument.teamId,
      projectId: projectDocument.projectId,
      isPrivate: projectDocument.isPrivate,
      ownerUserId: projectDocument.ownerUserId,
    })
    .from(projectDocument)
    .where(eq(projectDocument.id, documentId));
  if (!document) return null;
  const { isPrivate, ownerUserId, ...space } = document;
  const audience = isPrivate
    ? new Set([
        ownerUserId,
        ...(
          await db
            .select({ userId: projectDocumentMember.userId })
            .from(projectDocumentMember)
            .where(eq(projectDocumentMember.documentId, documentId))
        ).map((row) => row.userId),
      ])
    : null;
  return { space, audience };
}

// `users` are the members and agents a text names, or, for a reply, the author it answers among
// the agents: of the project for an issue, of the page's space for a document.
export async function mentionReach(
  projectId: number | null,
  actorUserId: string | null,
  target: MentionTarget,
  users: MentionedUsers,
): Promise<MentionReach> {
  let { memberIds } = users;
  let agentUserIds = target.place === 'comment' ? users.agentUserIds : [];
  if (target.on === 'document') {
    const found = await documentAudience(target.documentId);
    if (!found || found.space.projectId !== projectId) return { memberIds: [], agents: [] };
    const { space, audience } = found;
    const opened = (userId: string) => audience === null || audience.has(userId);
    if (space.projectId === null) {
      const readers = new Set(await spaceReaderIds(space));
      return {
        memberIds: memberIds.filter((userId) => readers.has(userId) && opened(userId)),
        agents: [],
      };
    }
    const contexts = await listMemberContexts(space.projectId);
    const may = (action: 'read' | 'edit') => (userId: string) => {
      const context = contexts.get(userId);
      return !!context && hasPermission(context.permissions, 'documents', action) && opened(userId);
    };
    memberIds = memberIds.filter(may('read'));
    agentUserIds = agentUserIds.filter(may('edit'));
  }
  const agents =
    projectId === null ? [] : await listMentionTriggerAgents(projectId, agentUserIds, actorUserId);
  return { memberIds, agents };
}

export interface MentionCandidate {
  userId: string;
  name: string;
  username: string;
  image: string | null;
  kind: 'member' | 'agent';
}

// The people of a team space or the workspace space who have a handle.
async function spaceNamed(space: DocumentSpace) {
  const ids = await spaceReaderIds(space);
  if (ids.length === 0) return [];
  const rows = await db
    .select({ userId: user.id, name: user.name, username: user.username, image: user.image })
    .from(user)
    .where(and(inArray(user.id, ids), isNotNull(user.username)))
    .orderBy(asc(user.name));
  return rows.map((row) => ({ ...row, kind: 'member' as const }));
}

// What the "@" menu offers the viewer at the target: everyone a mention written there
// would reach, the viewer left out. 404 for a document the viewer cannot open.
export async function listMentionCandidates(
  projectId: number | null,
  viewerId: string,
  target: MentionTarget,
): Promise<MentionCandidate[]> {
  let space: DocumentSpace | null = null;
  if (target.on === 'document') {
    const [visible] = await db
      .select({
        workspaceId: projectDocument.workspaceId,
        teamId: projectDocument.teamId,
        projectId: projectDocument.projectId,
      })
      .from(projectDocument)
      .where(and(eq(projectDocument.id, target.documentId), documentVisibleTo(viewerId)));
    if (!visible || visible.projectId !== projectId) {
      throw new HttpError(404, 'Document not found');
    }
    space = visible;
  }
  const named = (
    space && space.projectId === null
      ? await spaceNamed(space)
      : await listAssigneeCandidates(projectId!)
  ).filter((candidate) => candidate.username && candidate.userId !== viewerId);
  const reach = await mentionReach(projectId, viewerId, target, {
    memberIds: named.filter((c) => c.kind === 'member').map((c) => c.userId),
    agentUserIds: named.filter((c) => c.kind === 'agent').map((c) => c.userId),
  });
  const reached = new Set([...reach.memberIds, ...reach.agents.map((agent) => agent.userId)]);
  return named
    .filter((candidate) => reached.has(candidate.userId))
    .map(({ userId, name, username, image, kind }) => ({
      userId,
      name,
      username: username!,
      image,
      kind,
    }));
}

// Queues a run for each agent a comment reached. A comment an agent wrote starts no
// run, which stops agents from setting each other, or themselves, off.
export async function queueMentionRuns(input: {
  projectId: number;
  actorUserId: string | null;
  agents: MentionReach['agents'];
  prompt: string;
  source:
    | { issueId: number; sourceActivityId: number }
    | { documentId: number; sourceDocumentCommentId: string };
}): Promise<void> {
  if (input.agents.length === 0) return;
  if (input.actorUserId && (await isAgentUser(input.actorUserId))) return;
  for (const agent of input.agents) {
    await enqueueAgentRun({
      agentId: agent.id,
      projectId: input.projectId,
      issueId: null,
      sourceActivityId: null,
      ...input.source,
      requestedByUserId: input.actorUserId,
      startedByUserId: input.actorUserId,
      prompt: input.prompt,
      trigger: 'mention',
    });
  }
}
