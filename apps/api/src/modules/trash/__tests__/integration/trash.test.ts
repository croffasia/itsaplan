import { describe, it, expect, beforeEach } from 'bun:test';
import { db, issue, issueActivity, issueAttachment } from '@repo/db';
import { eq } from 'drizzle-orm';
import { api, authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember, joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { mcpRpc, mcpAccessToken } from '#tests/helpers/mcp';

async function setupProject() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'TRS', name: 'Trash Project' });
  const view = await asOwner.projects({ projectKey: 'TRS' }).get();
  const columns = view.data!.columns;
  return {
    owner,
    asOwner,
    projectId: view.data!.project.id,
    columnId: columns[0]!.id,
    doneColumnId: columns.find((c) => c.stateType === 'completed')!.id,
  };
}

function uploadFile(client: Api, issueId: number, name: string, content = 'hello trash') {
  return client.issues({ issueId }).attachments.post({
    file: new File([content], name, { type: 'text/plain' }),
  });
}

describe('trash', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('soft-deletes an issue and hides it from board, lists, search, export, shares, favorites, and raw attachments', async () => {
    const { asOwner, columnId } = await setupProject();

    const created = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({
        columnId,
        title: 'Secret Launch Plan',
        description: 'Details about launch',
      })
    ).data!;

    // Upload attachment, add comment, favorite, and enable public share.
    const att = (await uploadFile(asOwner, created.id, 'spec.txt', 'spec body')).data!;
    await asOwner.issues({ issueId: created.id }).comments.post({ body: 'Important note' });
    await asOwner.issues({ issueId: created.id }).favorite.put();
    const shareRes = await asOwner.issues({ issueId: created.id }).share.post();
    const shareToken = shareRes.data!.token;

    expect((await api.share.issue({ token: shareToken }).get()).status).toBe(200);
    expect((await api.attachments({ publicId: att.id }).raw.get()).status).toBe(200);

    // Delete the issue -> soft delete.
    const del = await asOwner.issues({ issueId: created.id }).delete();
    expect(del.status).toBe(204);

    // Hidden from direct read, board, list-all, search, favorites, export, share, raw attachment.
    expect((await asOwner.issues({ issueId: created.id }).get()).status).toBe(404);

    const board = (await asOwner.projects({ projectKey: 'TRS' }).issues.board.get()).data!;
    expect(board.issues.map((i) => i.id)).not.toContain(created.id);

    const allIssues = (await asOwner.issues.get()).data!;
    expect(allIssues.map((i) => i.id)).not.toContain(created.id);

    const projectSearch = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.search.get({
        query: { q: 'Secret Launch' },
      })
    ).data!;
    expect(projectSearch.map((i) => i.id)).not.toContain(created.id);

    const globalSearch = (await asOwner.issues.search.get({ query: { q: 'Secret Launch' } })).data!;
    expect(globalSearch.map((i) => i.id)).not.toContain(created.id);

    const workspaceId = await ownWorkspaceId(asOwner);
    const favorites = (await asOwner.workspaces({ workspaceId }).favorites.get()).data!;
    expect(
      favorites
        .filter((e) => e.type === 'favorite' && e.target.kind === 'issue')
        .map((e) => (e.type === 'favorite' ? e.target.id : null)),
    ).not.toContain(created.id);

    const exported = (await asOwner.projects({ projectKey: 'TRS' })['import-jobs'].export.get())
      .data!;
    expect(exported.issues.map((i) => i.identifier)).not.toContain(created.identifier);

    expect((await api.share.issue({ token: shareToken }).get()).status).toBe(404);
    expect((await api.attachments({ publicId: att.id }).raw.get()).status).toBe(404);

    // Listed in project trash with child counts.
    const trash = (await asOwner.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(trash.total).toBe(1);
    expect(trash.items[0]).toMatchObject({
      kind: 'issue',
      id: String(created.id),
      title: 'Secret Launch Plan',
      issueIdentifier: created.identifier,
      commentCount: 1,
      attachmentCount: 1,
      subtaskCount: 0,
      canRestore: true,
      canDelete: true,
    });
  });

  it('hides notifications for soft-deleted issues and comments, and restores them when restored', async () => {
    const { asOwner, columnId } = await setupProject();
    const member = await joinProject(asOwner, 'TRS', { name: 'Alice' });

    const created = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({
        columnId,
        title: 'Notify Target',
        assigneeUserId: member.userId,
      })
    ).data!;

    // Member has unread assignment notification.
    const beforeCount = (await member.api.notifications.unread.get()).data!.unread;
    expect(beforeCount).toBe(1);

    // Soft-deleting the issue hides the notification and drops unread count to 0.
    await asOwner.issues({ issueId: created.id }).delete();
    expect((await member.api.notifications.unread.get()).data!.unread).toBe(0);
    expect((await member.api.notifications.get()).data!.items).toHaveLength(0);

    // Restoring the issue makes the notification visible again.
    await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'issue' })({ id: String(created.id) })
      .restore.post();
    expect((await member.api.notifications.unread.get()).data!.unread).toBe(1);
  });

  it('cascades subtasks, comments, and attachments on delete and restore while preserving pre-deleted items', async () => {
    const { asOwner, columnId } = await setupProject();

    const parent = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Parent' })
    ).data!;
    const subtask = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({
        columnId,
        title: 'Child Task',
        parentId: parent.id,
      })
    ).data!;

    const keptComment = (
      await asOwner.issues({ issueId: parent.id }).comments.post({ body: 'Active comment' })
    ).data!;
    const keptReply = (
      await asOwner
        .issues({ issueId: parent.id })
        .comments.post({ body: 'Active reply', replyToId: keptComment.id })
    ).data!;
    const preDeletedComment = (
      await asOwner.issues({ issueId: parent.id }).comments.post({ body: 'Deleted earlier' })
    ).data!;
    await asOwner.comments({ commentId: preDeletedComment.id }).delete();

    const keptAtt = (await uploadFile(asOwner, parent.id, 'kept.txt', 'keep me')).data!;
    const preDeletedAtt = (await uploadFile(asOwner, parent.id, 'old.txt', 'old me')).data!;
    await asOwner.attachments({ publicId: preDeletedAtt.id }).delete();

    // Cascade-delete the parent issue.
    const del = await asOwner
      .issues({ issueId: parent.id })
      .delete(undefined, { query: { subtasks: 'cascade' } });
    expect(del.status).toBe(204);

    // Trash shows parent issue + pre-deleted comment + pre-deleted attachment (not the cascaded subtask or active children).
    const trash = (await asOwner.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(trash.total).toBe(3);
    const parentEntry = trash.items.find((i) => i.kind === 'issue')!;
    expect(parentEntry).toMatchObject({
      id: String(parent.id),
      subtaskCount: 1,
      commentCount: 2,
      attachmentCount: 1,
    });

    // Pre-deleted comment and attachment cannot be restored while parent issue is deleted.
    const blockedComment = await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'comment' })({ id: String(preDeletedComment.id) })
      .restore.post();
    expect(blockedComment.status).toBe(409);

    const blockedAtt = await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'attachment' })({ id: preDeletedAtt.id })
      .restore.post();
    expect(blockedAtt.status).toBe(409);

    // Restore the parent issue -> brings back parent, subtask, active comments, active attachment.
    const restored = await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'issue' })({ id: String(parent.id) })
      .restore.post();
    expect(restored.status).toBe(200);
    expect(restored.data).toMatchObject({ kind: 'issue', id: String(parent.id), restoredCount: 2 });

    const parentRead = (await asOwner.issues({ issueId: parent.id }).get()).data!;
    expect(parentRead.identifier).toBe(parent.identifier);
    expect(parentRead.subtasks.map((s) => s.id)).toEqual([subtask.id]);

    const feed = (await asOwner.issues({ issueId: parent.id }).feed.get()).data!.items;
    const commentIds = feed.filter((e) => e.kind === 'comment').map((e) => e.id);
    expect(commentIds).toContain(keptComment.id);
    expect(commentIds).toContain(keptReply.id);
    expect(commentIds).not.toContain(preDeletedComment.id);
    expect(feed.some((e) => e.kind === 'activity' && e.action === 'restored_from_trash')).toBe(
      true,
    );

    // Active attachment is back and readable; pre-deleted attachment stays in trash.
    const atts = (await asOwner.issues({ issueId: parent.id }).attachments.get()).data!;
    expect(atts.map((a) => a.id)).toEqual([keptAtt.id]);
    const rawKept = await api.attachments({ publicId: keptAtt.id }).raw.get();
    expect(rawKept.status).toBe(200);
    expect(String(rawKept.data)).toBe('keep me');
    expect((await api.attachments({ publicId: preDeletedAtt.id }).raw.get()).status).toBe(404);

    // Trash now has only the pre-deleted comment and attachment, both now restorable.
    const trashAfter = (await asOwner.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(trashAfter.total).toBe(2);
    expect(trashAfter.items.every((i) => !i.parentDeleted)).toBe(true);
  });

  it('soft-deletes and restores standalone comments (with replies) and attachments', async () => {
    const { asOwner, columnId } = await setupProject();
    const created = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Task' })
    ).data!;

    const comment = (
      await asOwner.issues({ issueId: created.id }).comments.post({ body: 'Top comment' })
    ).data!;
    const reply = (
      await asOwner
        .issues({ issueId: created.id })
        .comments.post({ body: 'Nested reply', replyToId: comment.id })
    ).data!;
    const att = (await uploadFile(asOwner, created.id, 'doc.txt', 'attachment bytes')).data!;

    await asOwner.comments({ commentId: comment.id }).delete();
    await asOwner.attachments({ publicId: att.id }).delete();

    // Filter by kind works.
    const onlyComments = (
      await asOwner.projects({ projectKey: 'TRS' }).trash.get({ query: { kind: 'comment' } })
    ).data!;
    expect(onlyComments.total).toBe(1);
    expect(onlyComments.items[0]).toMatchObject({
      kind: 'comment',
      id: String(comment.id),
      replyCount: 1,
    });

    const onlyAtts = (
      await asOwner.projects({ projectKey: 'TRS' }).trash.get({ query: { kind: 'attachment' } })
    ).data!;
    expect(onlyAtts.total).toBe(1);
    expect(onlyAtts.items[0]).toMatchObject({
      kind: 'attachment',
      id: att.id,
      title: 'doc.txt',
    });

    // Restore comment -> brings back reply too and logs comment_restored.
    const resComment = await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'comment' })({ id: String(comment.id) })
      .restore.post();
    expect(resComment.status).toBe(200);
    expect(resComment.data!.restoredCount).toBe(2);

    // Restore attachment -> raw bytes work again and logs attachment_restored.
    const resAtt = await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'attachment' })({ id: att.id })
      .restore.post();
    expect(resAtt.status).toBe(200);

    const feed = (await asOwner.issues({ issueId: created.id }).feed.get()).data!.items;
    expect(feed.map((e) => e.id)).toContain(comment.id);
    expect(feed.map((e) => e.id)).toContain(reply.id);
    expect(feed.some((e) => e.action === 'comment_restored')).toBe(true);
    expect(feed.some((e) => e.action === 'attachment_restored')).toBe(true);

    const raw = await api.attachments({ publicId: att.id }).raw.get();
    expect(raw.status).toBe(200);
    expect(String(raw.data)).toBe('attachment bytes');
  });

  it('permanently deletes issues, comments, and attachments from trash', async () => {
    const { asOwner, columnId } = await setupProject();
    const issueA = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Purge Issue' })
    ).data!;
    const subA = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({
        columnId,
        title: 'Purge Sub',
        parentId: issueA.id,
      })
    ).data!;
    const attA = (await uploadFile(asOwner, issueA.id, 'a.txt', 'bytes A')).data!;
    await asOwner
      .issues({ issueId: issueA.id })
      .delete(undefined, { query: { subtasks: 'cascade' } });

    const issueB = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Keep Issue' })
    ).data!;
    const commentB = (
      await asOwner.issues({ issueId: issueB.id }).comments.post({ body: 'Purge comment' })
    ).data!;
    const replyB = (
      await asOwner
        .issues({ issueId: issueB.id })
        .comments.post({ body: 'Purge reply', replyToId: commentB.id })
    ).data!;
    const attB = (await uploadFile(asOwner, issueB.id, 'b.txt', 'bytes B')).data!;
    await asOwner.comments({ commentId: commentB.id }).delete();
    await asOwner.attachments({ publicId: attB.id }).delete();

    // Permanently delete all three from trash.
    expect(
      (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(issueA.id) })
          .delete()
      ).status,
    ).toBe(204);
    expect(
      (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'comment' })({ id: String(commentB.id) })
          .delete()
      ).status,
    ).toBe(204);
    expect(
      (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'attachment' })({ id: attB.id })
          .delete()
      ).status,
    ).toBe(204);

    // Rows are removed from the database.
    expect(await db.select().from(issue).where(eq(issue.id, issueA.id))).toHaveLength(0);
    expect(await db.select().from(issue).where(eq(issue.id, subA.id))).toHaveLength(0);
    expect(
      await db.select().from(issueActivity).where(eq(issueActivity.id, commentB.id)),
    ).toHaveLength(0);
    expect(
      await db.select().from(issueActivity).where(eq(issueActivity.id, replyB.id)),
    ).toHaveLength(0);
    expect(
      await db.select().from(issueAttachment).where(eq(issueAttachment.publicId, attA.id)),
    ).toHaveLength(0);
    expect(
      await db.select().from(issueAttachment).where(eq(issueAttachment.publicId, attB.id)),
    ).toHaveLength(0);

    const trash = (await asOwner.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(trash.total).toBe(0);
  });

  it('enforces the access matrix for view, restore, and permanent delete', async () => {
    const { asOwner, columnId } = await setupProject();

    const viewerRole = (
      await createRole(asOwner, 'TRS', {
        name: 'Read Only',
        permissions: { work_items: { read: true } },
      })
    ).data!;
    const editorRole = (
      await createRole(asOwner, 'TRS', {
        name: 'Editor',
        permissions: { work_items: { read: true, create: true, edit: true, delete: true } },
      })
    ).data!;

    const asViewer = await addProjectMember(asOwner, 'TRS', viewerRole.id);
    const asEditorA = await addProjectMember(asOwner, 'TRS', editorRole.id);
    const asEditorB = await addProjectMember(asOwner, 'TRS', editorRole.id);
    const asOutsider = authedApi((await signUpTestUser({ name: 'Outsider' })).cookie);

    const ownerIssue = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId, title: 'Owner deleted' })
    ).data!;
    const editorAIssue = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId, title: 'Editor A deleted' })
    ).data!;

    await asOwner.issues({ issueId: ownerIssue.id }).delete();
    await asEditorA.issues({ issueId: editorAIssue.id }).delete();

    // Outsider cannot view, restore, or purge.
    expect((await asOutsider.projects({ projectKey: 'TRS' }).trash.get()).status).toBe(403);
    expect(
      (
        await asOutsider
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(ownerIssue.id) })
          .restore.post()
      ).status,
    ).toBe(403);
    expect(
      (
        await asOutsider
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(ownerIssue.id) })
          .delete()
      ).status,
    ).toBe(403);

    // Viewer can list trash, sees canRestore/canDelete=false, and is rejected on restore/purge.
    const viewerList = await asViewer.projects({ projectKey: 'TRS' }).trash.get();
    expect(viewerList.status).toBe(200);
    expect(viewerList.data!.total).toBe(2);
    expect(viewerList.data!.items.every((i) => !i.canRestore && !i.canDelete)).toBe(true);
    expect(
      (
        await asViewer
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(ownerIssue.id) })
          .restore.post()
      ).status,
    ).toBe(403);
    expect(
      (
        await asViewer
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(ownerIssue.id) })
          .delete()
      ).status,
    ).toBe(403);

    // Editor A can restore their own deleted item, cannot restore Owner's, cannot purge either.
    const editorAList = (await asEditorA.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(editorAList.items.find((i) => i.id === String(editorAIssue.id))!.canRestore).toBe(true);
    expect(editorAList.items.find((i) => i.id === String(ownerIssue.id))!.canRestore).toBe(false);
    expect(editorAList.items.every((i) => !i.canDelete)).toBe(true);

    expect(
      (
        await asEditorA
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(ownerIssue.id) })
          .restore.post()
      ).status,
    ).toBe(403);
    expect(
      (
        await asEditorA
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(editorAIssue.id) })
          .delete()
      ).status,
    ).toBe(403);

    // Editor B cannot restore Editor A's deleted item.
    expect(
      (
        await asEditorB
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(editorAIssue.id) })
          .restore.post()
      ).status,
    ).toBe(403);

    // Editor A restores their own deleted item -> succeeds.
    expect(
      (
        await asEditorA
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(editorAIssue.id) })
          .restore.post()
      ).status,
    ).toBe(200);

    // Delete again as Editor A; Owner can restore or purge anyone's deleted item.
    await asEditorA.issues({ issueId: editorAIssue.id }).delete();
    expect(
      (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(editorAIssue.id) })
          .restore.post()
      ).status,
    ).toBe(200);
    expect(
      (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(ownerIssue.id) })
          .delete()
      ).status,
    ).toBe(204);
  });

  it('paginates trash results and exposes MCP tools', async () => {
    const { owner, asOwner, columnId } = await setupProject();
    const ids: number[] = [];
    for (let i = 1; i <= 3; i++) {
      const created = (
        await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: `Item ${i}` })
      ).data!;
      await asOwner.issues({ issueId: created.id }).delete();
      ids.push(created.id);
    }

    const page1 = (
      await asOwner.projects({ projectKey: 'TRS' }).trash.get({ query: { page: 1, pageSize: 2 } })
    ).data!;
    expect(page1.total).toBe(3);
    expect(page1.items).toHaveLength(2);
    expect(page1.page).toBe(1);
    expect(page1.pageSize).toBe(2);

    const page2 = (
      await asOwner.projects({ projectKey: 'TRS' }).trash.get({ query: { page: 2, pageSize: 2 } })
    ).data!;
    expect(page2.total).toBe(3);
    expect(page2.items).toHaveLength(1);
    expect(page2.page).toBe(2);

    // MCP list_trash, restore_trash_item, purge_trash_item.
    const token = await mcpAccessToken(owner.cookie);
    const listed = await mcpRpc(token, 'tools/call', {
      name: 'list_trash',
      arguments: { projectKey: 'TRS' },
    });
    expect(listed.isError).toBeFalsy();
    expect((listed.structuredContent as { data: { total: number } }).data.total).toBe(3);

    const restored = await mcpRpc(token, 'tools/call', {
      name: 'restore_trash_item',
      arguments: {
        projectKey: 'TRS',
        kind: 'issue',
        id: String(ids[0]),
      },
    });
    expect(restored.isError).toBeFalsy();

    const purged = await mcpRpc(token, 'tools/call', {
      name: 'purge_trash_item',
      arguments: {
        projectKey: 'TRS',
        kind: 'issue',
        id: String(ids[1]),
      },
    });
    expect(purged.isError).toBeFalsy();

    const afterMcp = (await asOwner.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(afterMcp.total).toBe(1);
    expect(afterMcp.items[0]!.id).toBe(String(ids[2]));
  });
});
