import { beforeEach, describe, expect, it } from 'bun:test';
import { auth } from '@repo/auth';
import { agentRun, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import { createAgent } from '#tests/helpers/agents';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { mcpRpc } from '#tests/helpers/mcp';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { createComment, deleteComment, updateComment } from '../../activity';
import { addReaction, removeReaction } from '../../reactions';

async function setup() {
  const owner = authedApi((await signUpTestUser()).cookie);
  const projectId = (await createProject(owner, { key: 'MKT', name: 'Marketing' })).data!.id;
  const project = owner.projects({ projectKey: 'MKT' });
  const columnId = (await project.get()).data!.columns[0].id;
  const issueId = (await project.issues.post({ columnId, title: 'Review' })).data!.id;
  const role = await createRole(owner, 'MKT', {
    name: 'Client',
    permissions: { work_items: { read: true }, issue_comments: { create: true } },
  });
  const { api: client, userId } = await joinProject(owner, 'MKT', { roleId: role.data!.id });
  return { owner, issueId, client, userId, projectId };
}

describe('issue comment access', () => {
  beforeEach(resetDb);

  it('lets a reader discuss an issue without editing it or other authors’ comments', async () => {
    const { client, issueId, owner } = await setup();
    const issue = client.issues({ issueId });
    expect((await issue.get()).status).toBe(200);
    expect((await issue.patch({ title: 'Changed' })).status).toBe(403);
    expect((await issue.delete()).status).toBe(403);

    const comments = owner.issues({ issueId }).comments;
    const parent = (await comments.post({ body: 'Question' })).data!;
    const other = client.comments({ commentId: parent.id });
    expect((await other.patch({ body: 'Changed' })).status).toBe(403);
    expect((await other.delete()).status).toBe(403);
    expect((await other.reactions.post({ emoji: '👍' })).status).toBe(201);

    const reply = await issue.comments.post({ body: 'Answer', replyToId: parent.id });
    expect(reply.status).toBe(201);
    const mine = client.comments({ commentId: reply.data!.id });
    expect((await mine.patch({ body: 'Revised' })).data?.body).toBe('Revised');
    const followUp = (await comments.post({ body: 'Thanks', replyToId: reply.data!.id })).data!;
    expect((await mine.delete()).status).toBe(204);
    const feed = (await issue.feed.get({ query: { filter: 'comments' } })).data!.items;
    expect(feed.find((item) => item.id === followUp.id)).toMatchObject({
      body: 'Thanks',
      replyToId: parent.id,
    });
    expect(feed.some((item) => item.id === reply.data!.id)).toBe(false);
  });

  it('honours an explicit comment denial even for an issue editor', async () => {
    const { owner, issueId } = await setup();
    const role = await createRole(owner, 'MKT', {
      name: 'Editor',
      permissions: {
        work_items: { read: true, create: true, edit: true },
        issue_comments: { create: false },
      },
    });
    const { api } = await joinProject(owner, 'MKT', { roleId: role.data!.id });
    const issue = api.issues({ issueId });
    expect((await issue.patch({ title: 'Allowed' })).status).toBe(200);
    expect((await issue.comments.post({ body: 'Denied' })).status).toBe(403);
  });

  it('rejects writes when the issue changed projects since the guard resolved it', async () => {
    const { owner, issueId, userId, projectId, client } = await setup();
    const commentId = (await client.issues({ issueId }).comments.post({ body: 'Review' })).data!.id;
    const other = (await createProject(owner, { key: 'OPS', name: 'Operations' })).data!;
    expect((await owner.issues({ issueId }).move.post({ projectId: other.id })).status).toBe(200);
    const access = { projectId, canEditIssue: false };
    await expect(
      createComment({ issueId, actorUserId: userId, body: 'Late', access }),
    ).rejects.toThrow('Issue not found');
    await expect(updateComment(commentId, 'Late', userId, projectId, false)).rejects.toThrow(
      'Issue not found',
    );
    await expect(addReaction(commentId, userId, '👍', { projectId })).rejects.toThrow(
      'Issue not found',
    );
    await expect(removeReaction(commentId, userId, '👍', projectId)).rejects.toThrow(
      'Issue not found',
    );
    await expect(deleteComment(commentId, userId, projectId, false)).rejects.toThrow(
      'Issue not found',
    );
  });

  it('keeps agent mentions, edits and replies from starting runs, including through MCP', async () => {
    const { owner, client, issueId, userId } = await setup();
    const agent = (
      await createAgent(owner, 'MKT', {
        kind: 'internal',
        name: 'Bot',
        username: 'design',
      })
    ).data!.agent;
    const bot = await createComment({ issueId, actorUserId: agent.userId, body: 'Draft' });
    const reply = await client.issues({ issueId }).comments.post({ body: 'OK', replyToId: bot.id });
    expect(reply.status).toBe(201);
    const mention = '@' + agent.username;
    expect(
      (await client.comments({ commentId: reply.data!.id }).patch({ body: mention })).status,
    ).toBe(200);
    const { key } = await auth.api.createApiKey({ body: { userId, name: 'mcp' } });
    const response = await mcpRpc(key, 'tools/call', {
      name: 'add_comment',
      arguments: { issueId, body: mention },
    });
    expect(JSON.stringify(response)).toContain('"ok":true');
    expect(await db.select().from(agentRun).where(eq(agentRun.issueId, issueId))).toHaveLength(0);
  });
});
