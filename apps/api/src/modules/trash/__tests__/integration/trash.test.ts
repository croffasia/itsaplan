import { describe, it, expect, beforeEach } from 'bun:test';
import {
  agentRun,
  db,
  issue,
  issueActivity,
  issueAttachment,
  notificationDelivery,
} from '@repo/db';
import { and, eq } from 'drizzle-orm';
import { api, authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember, joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { mcpRpc, mcpAccessToken } from '#tests/helpers/mcp';
import { createAgent, setAgentProjectRole } from '#tests/helpers/agents';
import { enqueueOutbound } from '#modules/notifications/outbound';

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

  it('hides notifications for soft-deleted issues and clears comment link for soft-deleted comments, restoring both on restore', async () => {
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

    // Comment notification keeps the inbox entry with issueCommentId cleared on soft-delete,
    // and restores issueCommentId when the comment is restored.
    const comment = (
      await asOwner
        .issues({ issueId: created.id })
        .comments.post({ body: `@${member.username} heads up` })
    ).data!;
    const withComment = (await member.api.notifications.get()).data!.items;
    expect(withComment.some((n) => n.issueCommentId === comment.id)).toBe(true);

    await asOwner.comments({ commentId: comment.id }).delete();
    const afterCommentDelete = (await member.api.notifications.get()).data!.items;
    expect(afterCommentDelete.some((n) => n.issueCommentId === comment.id)).toBe(false);

    await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'comment' })({ id: String(comment.id) })
      .restore.post();
    const afterCommentRestore = (await member.api.notifications.get()).data!.items;
    expect(afterCommentRestore.some((n) => n.issueCommentId === comment.id)).toBe(true);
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

  it('prevents cross-project parent links and title leaks when moving a parent and restoring a trashed subtask', async () => {
    const { asOwner, columnId } = await setupProject();
    const projectB = (await createProject(asOwner, { key: 'PRB', name: 'Secret Project' })).data!;
    const colB = (await asOwner.projects({ projectKey: 'PRB' }).get()).data!.columns[0]!.id;

    const editorRole = (
      await createRole(asOwner, 'TRS', {
        name: 'Custom Editor',
        permissions: { work_items: { read: true, create: true, edit: true, delete: true } },
      })
    ).data!;
    const asEditorA = await addProjectMember(asOwner, 'TRS', editorRole.id);

    const parent = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Parent' })
    ).data!;
    const subtask = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({
        columnId,
        title: 'Subtask',
        parentId: parent.id,
      })
    ).data!;

    await asOwner.issues({ issueId: subtask.id }).delete();
    const moved = await asOwner
      .issues({ issueId: parent.id })
      .move.post({ projectId: projectB.id, columnId: colB });
    expect(moved.status).toBe(200);
    await asOwner.issues({ issueId: parent.id }).patch({ title: 'CONFIDENTIAL_AFTER_MOVE' });

    const restored = await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'issue' })({ id: String(subtask.id) })
      .restore.post();
    expect(restored.status).toBe(200);

    const detail = (await asEditorA.issues({ issueId: subtask.id }).get()).data!;
    expect(detail.parentId).toBeNull();
    expect(detail.parent).toBeNull();

    const listed = (await asEditorA.projects({ projectKey: 'TRS' }).issues.get()).data!;
    const entry = listed.find((i) => i.id === subtask.id)!;
    expect(entry.parentId).toBeNull();
    expect(entry.parent).toBeNull();
  });

  it('detaches a legacy cross-project parent on restore and never returns another project parent ref', async () => {
    const { asOwner, columnId } = await setupProject();
    await createProject(asOwner, { key: 'PRB', name: 'Secret Project' });
    const colB = (await asOwner.projects({ projectKey: 'PRB' }).get()).data!.columns[0]!.id;

    const foreignParent = (
      await asOwner
        .projects({ projectKey: 'PRB' })
        .issues.post({ columnId: colB, title: 'CONFIDENTIAL_FOREIGN' })
    ).data!;
    const local = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Local' })
    ).data!;
    await asOwner.issues({ issueId: local.id }).delete();
    await db.update(issue).set({ parentId: foreignParent.id }).where(eq(issue.id, local.id));

    const restored = await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'issue' })({ id: String(local.id) })
      .restore.post();
    expect(restored.status).toBe(200);

    const detail = (await asOwner.issues({ issueId: local.id }).get()).data!;
    expect(detail.parentId).toBeNull();
    expect(detail.parent).toBeNull();
  });

  it('serializes concurrent restore and purge without deleting restored attachments or comments', async () => {
    const { asOwner, columnId } = await setupProject();
    const task = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Race target' })
    ).data!;

    for (let trial = 0; trial < 5; trial++) {
      const att = (await uploadFile(asOwner, task.id, `race-${trial}.txt`, `payload-${trial}`))
        .data!;
      await asOwner.attachments({ publicId: att.id }).delete();

      const [resRestore, resPurge] = await Promise.all([
        asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'attachment' })({ id: att.id })
          .restore.post(),
        asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'attachment' })({ id: att.id })
          .delete(),
      ]);

      const statuses = [resRestore.status, resPurge.status].sort((a, b) => a - b);
      expect(statuses[1]).toBe(404);
      expect([200, 204]).toContain(statuses[0]);

      if (resRestore.status === 200) {
        const raw = await api.attachments({ publicId: att.id }).raw.get();
        expect(raw.status).toBe(200);
        expect(String(raw.data)).toBe(`payload-${trial}`);
      } else {
        expect((await api.attachments({ publicId: att.id }).raw.get()).status).toBe(404);
      }
    }

    for (let trial = 0; trial < 5; trial++) {
      const comment = (
        await asOwner.issues({ issueId: task.id }).comments.post({ body: `Comment ${trial}` })
      ).data!;
      await asOwner.comments({ commentId: comment.id }).delete();

      const [resRestore, resPurge] = await Promise.all([
        asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'comment' })({ id: String(comment.id) })
          .restore.post(),
        asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'comment' })({ id: String(comment.id) })
          .delete(),
      ]);

      const statuses = [resRestore.status, resPurge.status].sort((a, b) => a - b);
      expect(statuses[1]).toBe(404);
      expect([200, 204]).toContain(statuses[0]);

      const rows = await db.select().from(issueActivity).where(eq(issueActivity.id, comment.id));
      if (resRestore.status === 200) {
        expect(rows).toHaveLength(1);
        expect(rows[0]!.deletedAt).toBeNull();
      } else {
        expect(rows).toHaveLength(0);
      }
    }
  });

  it('allows only one concurrent restore request to succeed and writes one activity entry', async () => {
    const { asOwner, columnId } = await setupProject();
    const task = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId, title: 'Multi restore' })
    ).data!;
    await asOwner.issues({ issueId: task.id }).delete();

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'issue' })({ id: String(task.id) })
          .restore.post(),
      ),
    );
    const ok = results.filter((r) => r.status === 200);
    const notFound = results.filter((r) => r.status === 404);
    expect(ok).toHaveLength(1);
    expect(notFound).toHaveLength(4);

    const feed = (await asOwner.issues({ issueId: task.id }).feed.get()).data!.items;
    const restoredEntries = feed.filter(
      (e) => e.kind === 'activity' && e.action === 'restored_from_trash',
    );
    expect(restoredEntries).toHaveLength(1);
  });

  it('refuses restoring a trashed subtask when doing so would exceed MAX_SUBTASK_DEPTH', async () => {
    const { asOwner, columnId } = await setupProject();

    let prevId: number | undefined;
    for (let level = 1; level <= 7; level++) {
      const created = (
        await asOwner.projects({ projectKey: 'TRS' }).issues.post({
          columnId,
          title: `L${level}`,
          parentId: prevId,
        })
      ).data!;
      prevId = created.id;
    }
    const rootX = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'RootX' })
    ).data!;
    const childX = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId, title: 'ChildX', parentId: rootX.id })
    ).data!;

    await asOwner.issues({ issueId: childX.id }).delete();
    const moved = await asOwner.issues({ issueId: rootX.id }).patch({ parentId: prevId });
    expect(moved.status).toBe(200);

    const res = await asOwner
      .projects({ projectKey: 'TRS' })
      .trash({ kind: 'issue' })({ id: String(childX.id) })
      .restore.post();
    expect(res.status as number).toBe(400);
    expect((await asOwner.issues({ issueId: childX.id }).get()).status).toBe(404);
  });

  it('hides trashed issue metadata from agent runs list and skips trashed issues on external runner claim', async () => {
    const { asOwner, projectId, columnId } = await setupProject();
    const view = (await asOwner.projects({ projectKey: 'TRS' }).get()).data!;
    const created = await createAgent(asOwner, 'TRS', {
      name: 'Runner Bot',
      username: 'runnerbot',
      kind: 'external',
    });
    const { agent, apiKey } = created.data!;

    const task = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId, title: 'AgentSecretTitle' })
    ).data!;
    const [runRow] = await db
      .insert(agentRun)
      .values({
        agentId: agent.id,
        projectId,
        issueId: task.id,
        status: 'success',
        trigger: 'mention',
        prompt: 'help',
        threadId: `issue:${task.id}:${projectId}:${agent.id}`,
      })
      .returning({ id: agentRun.id });

    await asOwner.issues({ issueId: task.id }).delete();

    const runsRes = await asOwner
      .teams({ teamId: view.project.teamId })
      ['ai-agents']({ agentId: agent.id })
      .runs.get();
    expect(runsRes.status).toBe(200);
    const listed = runsRes.data!.items.find((r) => r.id === runRow!.id)!;
    expect(listed.issueIdentifier).toBeNull();
    expect(listed.issueTitle).toBeNull();

    // Pending run on a trashed issue must not be claimed by an external runner.
    await db.insert(agentRun).values({
      agentId: agent.id,
      projectId,
      issueId: task.id,
      status: 'pending',
      trigger: 'mention',
      prompt: 'do not claim',
      threadId: `issue:${task.id}:${projectId}:${agent.id}:2`,
      nextAttemptAt: new Date(Date.now() - 1000),
    });
    const claim = await api['agent-runs'].claim.post(undefined, {
      headers: { 'x-api-key': apiKey! },
    });
    expect(claim.status).toBe(200);
    expect(claim.data!.run).toBeNull();
  });

  it('skips outbound notification delivery for soft-deleted issues and comments', async () => {
    const { owner, asOwner, projectId, columnId } = await setupProject();
    const member = await joinProject(asOwner, 'TRS', { name: 'Alice' });
    await asOwner
      .workspaces({ workspaceId: await ownWorkspaceId(asOwner) })
      ['notification-settings'].put({
        smtp: {
          enabled: true,
          host: 'smtp.example.com',
          port: 587,
          encryption: 'none',
          username: 'mailer@example.com',
          password: 'secret',
          timeout: null,
        },
      });
    const events = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'TRS' })['notification-preferences'].put({
      emailEvents: events,
      telegramEvents: events,
    });

    const task = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Secret Issue' })
    ).data!;
    const comment = (
      await asOwner.issues({ issueId: task.id }).comments.post({ body: 'Secret comment' })
    ).data!;
    await db.delete(notificationDelivery);

    await asOwner.comments({ commentId: comment.id }).delete();
    await enqueueOutbound(
      [
        {
          id: 1,
          userId: member.userId,
          projectId,
          issueId: task.id,
          type: 'commented',
          actorUserId: owner.userId,
          sourceActivityId: comment.id,
        },
      ],
      'Owner',
      comment.id,
    );
    expect(await db.select().from(notificationDelivery)).toHaveLength(0);

    await asOwner.issues({ issueId: task.id }).delete();
    await enqueueOutbound(
      [
        {
          id: 2,
          userId: member.userId,
          projectId,
          issueId: task.id,
          type: 'assigned',
          actorUserId: owner.userId,
          sourceActivityId: null,
        },
      ],
      'Owner',
      null,
    );
    expect(await db.select().from(notificationDelivery)).toHaveLength(0);
  });

  it('keeps trashed subtasks visible in trash if their deletedByParentId points to an active issue', async () => {
    const { asOwner, columnId } = await setupProject();
    const parent = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId, title: 'Active Parent' })
    ).data!;
    const child = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId, title: 'Orphaned Subtask', parentId: parent.id })
    ).data!;
    await db
      .update(issue)
      .set({ deletedAt: new Date(), deletedByParentId: parent.id })
      .where(eq(issue.id, child.id));

    const trash = (await asOwner.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(trash.items.map((i) => i.id)).toContain(String(child.id));
  });

  it('refuses removing links to soft-deleted issues from active issues and documents', async () => {
    const { asOwner, columnId } = await setupProject();
    const active = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Active' })
    ).data!;
    const doomed = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Doomed' })
    ).data!;
    const link = (
      await asOwner.issues({ issueId: active.id }).links.post({
        targetIssueId: doomed.id,
        kind: 'relates',
      })
    ).data!;
    const doc = (await asOwner.projects({ projectKey: 'TRS' }).documents.post({ title: 'Spec' }))
      .data!;
    await asOwner.documents({ documentId: doc.id }).issues.post({ issueId: doomed.id });

    await asOwner.issues({ issueId: doomed.id }).delete();

    // Removing the link by linkId from the active issue must not write link_remove onto the trashed issue.
    const delLink = await asOwner
      .issues({ issueId: active.id })
      .links({ linkId: link.id })
      .delete();
    expect(delLink.status).toBe(404);
    const linkRemoveRows = await db
      .select()
      .from(issueActivity)
      .where(and(eq(issueActivity.issueId, doomed.id), eq(issueActivity.action, 'link_remove')));
    expect(linkRemoveRows).toHaveLength(0);

    // Removing the document-issue link for a trashed issue returns 404.
    const delDocLink = await asOwner
      .documents({ documentId: doc.id })
      .issues({ issueId: doomed.id })
      .delete();
    expect(delDocLink.status).toBe(404);
  });

  it('excludes trashed issues from column delete approval subject counts', async () => {
    const { asOwner, projectId, columnId } = await setupProject();
    const view = (await asOwner.projects({ projectKey: 'TRS' }).get()).data!;
    const doomed = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .columns.post({ name: 'Temp', stateType: 'started' })
    ).data!;
    const active = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId: doomed.id, title: 'Active in col' })
    ).data!;
    const trashed = (
      await asOwner
        .projects({ projectKey: 'TRS' })
        .issues.post({ columnId: doomed.id, title: 'Trashed in col' })
    ).data!;
    await asOwner.issues({ issueId: trashed.id }).delete();
    expect(active.id).toBeGreaterThan(0);

    const created = await createAgent(asOwner, 'TRS', {
      name: 'Col Bot',
      username: 'colbot',
      kind: 'external',
    });
    const role = (
      await createRole(asOwner, 'TRS', {
        name: 'Custom States',
        permissions: {
          states: { read: true, create: true, edit: true, delete: true },
          work_items: { read: true, create: true, edit: true, delete: true },
        },
      })
    ).data!;
    await setAgentProjectRole(asOwner, 'TRS', created.data!.agent.userId, role.id);
    await asOwner
      .teams({ teamId: view.project.teamId })
      ['approval-actions'].put({ actions: ['delete_column'], ask: true });

    const held = await api
      .projects({ projectKey: 'TRS' })
      .columns({ columnId: doomed.id })
      .delete(
        { mode: 'move', targetColumnId: columnId },
        { headers: { 'x-api-key': created.data!.apiKey! } },
      );
    expect(held.status).toBe(403);
    const approvals = (await asOwner['agent-approvals'].get({ query: { state: 'open' } })).data!
      .items;
    expect(approvals).toHaveLength(1);
    expect(approvals[0]!.subject!.cards[0]!.contents).toEqual([
      { of: 'items', count: 1, stays: true },
    ]);
    expect(projectId).toBeGreaterThan(0);
  });

  it('never leaves active comments or attachments on a soft-deleted issue under concurrent delete and restore', async () => {
    const { asOwner, columnId } = await setupProject();

    for (let trial = 0; trial < 10; trial++) {
      const task = (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .issues.post({ columnId, title: `Att race ${trial}` })
      ).data!;
      const att = (await uploadFile(asOwner, task.id, `f-${trial}.txt`, 'bytes')).data!;
      await asOwner.attachments({ publicId: att.id }).delete();

      const stagger = trial % 4;
      const [resDel, resRestore] = await Promise.all([
        asOwner.issues({ issueId: task.id }).delete(),
        (async () => {
          if (stagger > 0) await Bun.sleep(stagger);
          return asOwner
            .projects({ projectKey: 'TRS' })
            .trash({ kind: 'attachment' })({ id: att.id })
            .restore.post();
        })(),
      ]);

      expect(resDel.status).toBe(204);
      expect([200, 409]).toContain(resRestore.status);

      const [attRow] = await db
        .select({ deletedAt: issueAttachment.deletedAt })
        .from(issueAttachment)
        .where(eq(issueAttachment.publicId, att.id));
      expect(attRow!.deletedAt).not.toBeNull();
    }

    for (let trial = 0; trial < 10; trial++) {
      const task = (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .issues.post({ columnId, title: `Comment race ${trial}` })
      ).data!;
      const comment = (
        await asOwner.issues({ issueId: task.id }).comments.post({ body: `c-${trial}` })
      ).data!;
      await asOwner.comments({ commentId: comment.id }).delete();

      const stagger = trial % 4;
      const [resDel, resRestore] = await Promise.all([
        asOwner.issues({ issueId: task.id }).delete(),
        (async () => {
          if (stagger > 0) await Bun.sleep(stagger);
          return asOwner
            .projects({ projectKey: 'TRS' })
            .trash({ kind: 'comment' })({ id: String(comment.id) })
            .restore.post();
        })(),
      ]);

      expect(resDel.status).toBe(204);
      expect([200, 409]).toContain(resRestore.status);

      const [commentRow] = await db
        .select({ deletedAt: issueActivity.deletedAt })
        .from(issueActivity)
        .where(eq(issueActivity.id, comment.id));
      expect(commentRow!.deletedAt).not.toBeNull();
    }
  });

  it('never leaves an active subtask under a soft-deleted parent under concurrent delete and restore', async () => {
    const { asOwner, columnId } = await setupProject();

    for (let trial = 0; trial < 10; trial++) {
      const parent = (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .issues.post({ columnId, title: `Parent race ${trial}` })
      ).data!;
      const subtask = (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .issues.post({ columnId, title: `Subtask race ${trial}`, parentId: parent.id })
      ).data!;
      await asOwner.issues({ issueId: subtask.id }).delete();

      const stagger = trial % 3;
      const [resDel, resRestore] = await Promise.all([
        asOwner.issues({ issueId: parent.id }).delete(),
        (async () => {
          if (stagger > 0) await Bun.sleep(stagger);
          return asOwner
            .projects({ projectKey: 'TRS' })
            .trash({ kind: 'issue' })({ id: String(subtask.id) })
            .restore.post();
        })(),
      ]);

      const statuses = [resDel.status, resRestore.status].sort((a, b) => a - b);
      expect(statuses[1]).toBe(409);
      expect([200, 204]).toContain(statuses[0]);

      const [parentRow] = await db
        .select({ deletedAt: issue.deletedAt })
        .from(issue)
        .where(eq(issue.id, parent.id));
      const [subtaskRow] = await db
        .select({ deletedAt: issue.deletedAt })
        .from(issue)
        .where(eq(issue.id, subtask.id));
      expect(parentRow!.deletedAt !== null && subtaskRow!.deletedAt === null).toBe(false);
    }
  });

  it('hides trashed internal comments, attachments, counts, and restore logs from readers without internal_comments', async () => {
    const { asOwner, columnId } = await setupProject();
    const role = (
      await createRole(asOwner, 'TRS', {
        name: 'ClientEditor',
        permissions: {
          work_items: { read: true, create: true, edit: true },
          comments: { create: true },
          internal_comments: {},
          attachments: { create: true },
        },
      })
    ).data!;
    const client = await joinProject(asOwner, 'TRS', { roleId: role.id, name: 'Client' });

    const activeIssue = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Active task' })
    ).data!;
    const publicComment = (
      await asOwner.issues({ issueId: activeIssue.id }).comments.post({ body: 'Public note' })
    ).data!;
    const internalReply = (
      await asOwner.issues({ issueId: activeIssue.id }).comments.post({
        body: 'Hidden reply',
        replyToId: publicComment.id,
        internal: true,
      })
    ).data!;
    const internalComment = (
      await asOwner.issues({ issueId: activeIssue.id }).comments.post({
        body: 'Secret standalone note',
        internal: true,
      })
    ).data!;
    const internalAttachment = (
      await asOwner.issues({ issueId: activeIssue.id }).attachments.post({
        file: new File(['secret'], 'secret-plan.txt', { type: 'text/plain' }),
        internal: true,
      })
    ).data!;
    expect(internalReply.internal).toBe(true);

    // Owner deletes the public comment (cascading the internal reply), the standalone internal
    // comment, and the standalone internal attachment.
    expect((await asOwner.comments({ commentId: publicComment.id }).delete()).status).toBe(204);
    expect((await asOwner.comments({ commentId: internalComment.id }).delete()).status).toBe(204);
    expect((await asOwner.attachments({ publicId: internalAttachment.id }).delete()).status).toBe(
      204,
    );

    // Also trash an issue that holds one public + one internal comment and one public + one internal file.
    const trashedIssue = (
      await asOwner.projects({ projectKey: 'TRS' }).issues.post({ columnId, title: 'Mixed task' })
    ).data!;
    await asOwner.issues({ issueId: trashedIssue.id }).comments.post({ body: 'Open text' });
    await asOwner
      .issues({ issueId: trashedIssue.id })
      .comments.post({ body: 'Internal text', internal: true });
    await uploadFile(asOwner, trashedIssue.id, 'open.txt', 'open');
    await asOwner.issues({ issueId: trashedIssue.id }).attachments.post({
      file: new File(['x'], 'hidden.txt', { type: 'text/plain' }),
      internal: true,
    });
    expect((await asOwner.issues({ issueId: trashedIssue.id }).delete()).status).toBe(204);

    // Owner sees everything, including internal items and full counts.
    const ownerTrash = (await asOwner.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(ownerTrash.total).toBe(4);
    expect(
      ownerTrash.items.find((i) => i.kind === 'issue' && i.id === String(trashedIssue.id)),
    ).toMatchObject({
      commentCount: 2,
      attachmentCount: 2,
    });
    expect(
      ownerTrash.items.find((i) => i.kind === 'comment' && i.id === String(publicComment.id)),
    ).toMatchObject({
      replyCount: 1,
    });

    // Client sees neither the internal comment nor the internal attachment, and only public counts.
    const clientTrash = (await client.api.projects({ projectKey: 'TRS' }).trash.get()).data!;
    expect(clientTrash.total).toBe(2);
    expect(JSON.stringify(clientTrash)).not.toMatch(/secret/i);
    expect(
      clientTrash.items.find((i) => i.kind === 'issue' && i.id === String(trashedIssue.id)),
    ).toMatchObject({
      commentCount: 1,
      attachmentCount: 1,
    });
    expect(
      clientTrash.items.find((i) => i.kind === 'comment' && i.id === String(publicComment.id)),
    ).toMatchObject({
      replyCount: 0,
    });

    // Client gets 404 when trying to restore an internal comment or internal attachment.
    expect(
      (
        await client.api
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'comment' })({ id: String(internalComment.id) })
          .restore.post()
      ).status,
    ).toBe(404);
    expect(
      (
        await client.api
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'attachment' })({ id: internalAttachment.id })
          .restore.post()
      ).status,
    ).toBe(404);

    // Owner restores the internal comment and attachment; their restore activity stays internal.
    expect(
      (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'comment' })({ id: String(internalComment.id) })
          .restore.post()
      ).status,
    ).toBe(200);
    expect(
      (
        await asOwner
          .projects({ projectKey: 'TRS' })
          .trash({ kind: 'attachment' })({ id: internalAttachment.id })
          .restore.post()
      ).status,
    ).toBe(200);

    const clientFeed = (
      await client.api.issues({ issueId: activeIssue.id }).feed.get({ query: {} })
    ).data!.items;
    expect(
      clientFeed.some(
        (item) => item.action === 'comment_restored' || item.action === 'attachment_restored',
      ),
    ).toBe(false);
    expect(JSON.stringify(clientFeed)).not.toContain('secret-plan.txt');

    const ownerFeed = (await asOwner.issues({ issueId: activeIssue.id }).feed.get({ query: {} }))
      .data!.items;
    expect(
      ownerFeed.filter(
        (item) =>
          (item.action === 'comment_restored' || item.action === 'attachment_restored') &&
          item.internal,
      ),
    ).toHaveLength(2);
  });

  it('restores a comment and a file with the right that deletes each, without issue edit', async () => {
    const { asOwner, columnId } = await setupProject();
    const work_items = { read: true };
    const role = (
      await createRole(asOwner, 'TRS', {
        name: 'Commenter',
        permissions: {
          work_items,
          comments: { create: true },
          internal_comments: { read: true, create: true },
          attachments: { create: true, edit: true, delete: true },
        },
      })
    ).data!;
    const member = await addProjectMember(asOwner, 'TRS', role.id);
    const project = asOwner.projects({ projectKey: 'TRS' });
    const issueId = (await project.issues.post({ columnId, title: 'Task' })).data!.id;
    const none = { comments: {}, internal_comments: {}, attachments: {} };
    const setRights = async (rights: Record<string, Record<string, boolean>>) => {
      const teamId = (await project.get()).data!.project.teamId;
      const saved = await asOwner
        .teams({ teamId })
        .roles({ roleId: role.id })
        .patch({ permissions: { ...none, work_items, ...rights } });
      expect(saved.status).toBe(200);
    };

    const comments = member.issues({ issueId }).comments;
    const open = (await comments.post({ body: 'Mine' })).data!;
    const internal = (await comments.post({ body: 'Mine, internal', internal: true })).data!;
    const file = (await uploadFile(member, issueId, 'mine.txt')).data!;
    expect((await member.comments({ commentId: open.id }).delete()).status).toBe(204);
    expect((await member.comments({ commentId: internal.id }).delete()).status).toBe(204);
    expect((await member.attachments({ publicId: file.id }).delete()).status).toBe(204);

    const trash = member.projects({ projectKey: 'TRS' }).trash;
    const restorable = async () =>
      Object.fromEntries((await trash.get()).data!.items.map((i) => [i.id, i.canRestore]));
    const restore = async (kind: 'comment' | 'attachment', id: string) =>
      (await trash({ kind })({ id }).restore.post()).status;

    // Reading the internal comments is not enough to bring one back.
    await setRights({ internal_comments: { read: true } });
    expect(await restorable()).toEqual({
      [open.id]: false,
      [internal.id]: false,
      [file.id]: false,
    });
    expect(await restore('comment', String(open.id))).toBe(403);
    expect(await restore('comment', String(internal.id))).toBe(403);
    expect(await restore('attachment', file.id)).toBe(403);

    await setRights({ comments: { create: true }, internal_comments: { read: true } });
    expect(await restorable()).toEqual({ [open.id]: true, [internal.id]: false, [file.id]: false });
    expect(await restore('comment', String(internal.id))).toBe(403);
    expect(await restore('comment', String(open.id))).toBe(200);

    await setRights({
      internal_comments: { read: true, create: true },
      attachments: { create: true, edit: true, delete: true },
    });
    expect(await restorable()).toEqual({ [internal.id]: true, [file.id]: true });
    expect(await restore('comment', String(internal.id))).toBe(200);
    expect(await restore('attachment', file.id)).toBe(200);
  });
});
