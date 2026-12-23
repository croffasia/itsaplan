import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';

// A comment on a Docs page is deleted by its author or by whoever runs the space's Docs, with
// its replies when it starts a thread. It takes emoji reactions as an issue comment does, and
// its author hears about a member's reactions once.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'DOC', name: 'Documents' });
  const page = (
    await asOwner.projects({ projectKey: 'DOC' }).documents.post({ title: 'Plan', content: 'Hi' })
  ).data!;
  const member = await joinProject(asOwner, 'DOC', { name: 'Member' });
  return { owner, asOwner, member, documentId: page.id };
}

describe('document comment reactions and deletes', () => {
  beforeEach(resetDb);

  it('lists reactions, keeps one per emoji and member, and takes them back', async () => {
    const { asOwner, member, documentId } = await setup();
    const doc = asOwner.documents({ documentId });
    const comment = (await doc.comments.post({ body: 'Looks good' })).data!;
    const entry = member.api.documents({ documentId }).comments({ commentId: comment.id });
    const added = await entry.reactions.post({ emoji: '👍' });
    expect(added.status).toBe(201);
    expect(added.data).toEqual([{ emoji: '👍', users: [{ id: member.userId, name: 'Member' }] }]);
    expect((await entry.reactions.post({ emoji: '👍' })).data).toHaveLength(1);
    expect((await doc.comments.get()).data![0].reactions).toEqual(added.data!);
    expect((await entry.reactions({ emoji: '👍' }).delete()).status).toBe(204);
    expect((await doc.comments.get()).data![0].reactions).toEqual([]);
  });

  it('lists the comments to many readers at once', async () => {
    const { asOwner, documentId } = await setup();
    const doc = asOwner.documents({ documentId });
    await doc.comments.post({ body: 'Looks good' });

    // More than the database pool has connections.
    const results = await Promise.all(Array.from({ length: 20 }, () => doc.comments.get()));

    expect(results.map((result) => result.data?.length)).toEqual(Array(20).fill(1));
  });

  it('refuses text that is not one emoji', async () => {
    const { asOwner, documentId } = await setup();
    const doc = asOwner.documents({ documentId });
    const comment = (await doc.comments.post({ body: 'Looks good' })).data!;
    const entry = doc.comments({ commentId: comment.id });
    expect((await entry.reactions.post({ emoji: 'ok' })).status).toBe(400);
  });

  it("tells the author once about a member's reactions, and nobody about their own", async () => {
    const { asOwner, member, documentId } = await setup();
    const comment = (await asOwner.documents({ documentId }).comments.post({ body: 'Hi' })).data!;
    await asOwner.documents({ documentId }).comments({ commentId: comment.id }).reactions.post({
      emoji: '🎉',
    });
    const entry = member.api.documents({ documentId }).comments({ commentId: comment.id });
    await entry.reactions.post({ emoji: '👍' });
    await entry.reactions.post({ emoji: '🚀' });
    const inbox = (await asOwner.notifications.get({ query: {} })).data!.items;
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      type: 'reacted',
      reactionEmoji: '👍',
      actorUserId: member.userId,
      documentId,
      documentCommentId: comment.id,
    });
  });

  it('lets the author and the project owner delete a comment, not another member', async () => {
    const { asOwner, member, documentId } = await setup();
    const own = asOwner.documents({ documentId });
    const theirs = member.api.documents({ documentId });
    const ownerComment = (await own.comments.post({ body: 'Mine' })).data!;
    const memberComment = (await theirs.comments.post({ body: 'Theirs' })).data!;
    expect((await theirs.comments({ commentId: ownerComment.id }).delete()).status).toBe(403);
    expect((await theirs.comments({ commentId: memberComment.id }).delete()).status).toBe(204);
    const again = (await theirs.comments.post({ body: 'Again' })).data!;
    expect((await own.comments({ commentId: again.id }).delete()).status).toBe(204);
    expect((await own.comments.get()).data!.map((comment) => comment.body)).toEqual(['Mine']);
  });

  it('deletes the replies of a thread with its first comment', async () => {
    const { asOwner, documentId } = await setup();
    const doc = asOwner.documents({ documentId });
    const thread = (await doc.comments.post({ body: 'Question' })).data!;
    await doc.comments.post({ body: 'Answer', parentId: thread.id });
    expect((await doc.comments({ commentId: thread.id }).delete()).status).toBe(204);
    expect((await doc.comments.get()).data).toEqual([]);
  });

  it('answers 404 for a comment of another page', async () => {
    const { asOwner, documentId } = await setup();
    const other = (await asOwner.projects({ projectKey: 'DOC' }).documents.post({ title: 'Other' }))
      .data!;
    const comment = (await asOwner.documents({ documentId }).comments.post({ body: 'Hi' })).data!;
    const elsewhere = asOwner
      .documents({ documentId: other.id })
      .comments({ commentId: comment.id });
    expect((await elsewhere.delete()).status).toBe(404);
    expect((await elsewhere.reactions.post({ emoji: '👍' })).status).toBe(404);
  });
});
