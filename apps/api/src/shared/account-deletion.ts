import {
  aiAgent,
  apikey,
  db,
  documentAsset,
  projectDocument,
  user,
  workspaceManager,
} from '@repo/db';
import { and, asc, eq, inArray, notInArray, or, sql } from 'drizzle-orm';
import { deleteObjects } from '@repo/storage';
import { stopAnswersOfAccount } from '#modules/agents/chat/answer-traces';
import { deleteThreadsWhere } from '#modules/agents/core/runtime/memory';
import { deleteUnusedAvatars } from '#modules/avatars/service';
import { notifyPendingJoinRequests } from '#modules/join-requests/service';
import { releaseWorkspaces } from '#modules/teams/service';
import { lockDocumentTrees } from '#modules/documents/space';

export async function deleteAccount(userId: string): Promise<boolean> {
  // With the account gone, someone else may answer the requests to join the workspaces it manages.
  const managed = await db
    .select({ workspaceId: workspaceManager.workspaceId })
    .from(workspaceManager)
    .where(eq(workspaceManager.userId, userId));
  // Before the account goes, so nothing it owned is left without an owner.
  await releaseWorkspaces(userId);
  await stopAnswersOfAccount(userId);
  const result = await db.transaction(async (tx) => {
    const [account] = await tx
      .select({ image: user.image })
      .from(user)
      .where(eq(user.id, userId))
      .for('update');
    if (!account) return { deleted: false, assetKeys: [] as string[], image: null };

    // Document writers take an actor lock before the tree lock of the page's space. Keep the
    // same ordering here so account deletion cannot race an autosave or move.
    const ownedSpaces = await tx
      .selectDistinct({
        workspaceId: projectDocument.workspaceId,
        teamId: projectDocument.teamId,
        projectId: projectDocument.projectId,
      })
      .from(projectDocument)
      .where(eq(projectDocument.ownerUserId, userId));
    await lockDocumentTrees(tx, ownedSpaces);

    // Lock the pages before reading their asset keys. An upload that started before
    // account deletion either commits first and is included here, or observes the
    // deleted page and removes the newly written object in its failure cleanup.
    const privateDocuments = await tx
      .select({ id: projectDocument.id })
      .from(projectDocument)
      .where(and(eq(projectDocument.ownerUserId, userId), eq(projectDocument.isPrivate, true)))
      .for('update');
    const assets =
      privateDocuments.length === 0
        ? []
        : await tx
            .select({ s3Key: documentAsset.s3Key })
            .from(documentAsset)
            .where(
              inArray(
                documentAsset.documentId,
                privateDocuments.map((document) => document.id),
              ),
            );

    // Detach surviving pages explicitly before FK cleanup. This creates a new
    // optimistic version and immutable checkpoint instead of silently rewriting
    // the latest revision when a private parent or owner disappears.
    const privateDocumentIds = privateDocuments.map((document) => document.id);
    const ownPublic = and(
      eq(projectDocument.isPrivate, false),
      eq(projectDocument.ownerUserId, userId),
    );
    const survivingDocuments = await tx
      .select({
        id: projectDocument.id,
        ownerUserId: projectDocument.ownerUserId,
        parentId: projectDocument.parentId,
      })
      .from(projectDocument)
      .where(
        privateDocumentIds.length > 0
          ? or(
              ownPublic,
              and(
                inArray(projectDocument.parentId, privateDocumentIds),
                notInArray(projectDocument.id, privateDocumentIds),
              ),
            )
          : ownPublic,
      )
      .orderBy(asc(projectDocument.id))
      .for('update');
    for (const document of survivingDocuments) {
      await tx
        .update(projectDocument)
        .set({
          ...(document.ownerUserId === userId ? { ownerUserId: null } : {}),
          ...(document.parentId !== null && privateDocumentIds.includes(document.parentId)
            ? { parentId: null }
            : {}),
          updatedByUserId: userId,
          updatedAt: sql`now()`,
          version: sql`${projectDocument.version} + 1`,
        })
        .where(eq(projectDocument.id, document.id));
    }

    await tx
      .delete(projectDocument)
      .where(and(eq(projectDocument.ownerUserId, userId), eq(projectDocument.isPrivate, true)));
    // The agent of a bot account goes by the cascade on its user; its threads do not.
    const agents = await tx
      .select({ id: aiAgent.id })
      .from(aiAgent)
      .where(eq(aiAgent.userId, userId));
    await deleteThreadsWhere(
      tx,
      'agentId',
      agents.map((agent) => agent.id),
    );
    await tx.delete(user).where(eq(user.id, userId));
    // apikey.reference_id has no foreign key to user, so nothing cascades to it. After the
    // user row, so the cascade locks the agent row before its keys, as regenerateKey does.
    await tx.delete(apikey).where(eq(apikey.referenceId, userId));
    return { deleted: true, assetKeys: assets.map((asset) => asset.s3Key), image: account.image };
  });

  await deleteObjects(result.assetKeys);
  await deleteUnusedAvatars([result.image]);
  for (const { workspaceId } of managed) await notifyPendingJoinRequests(workspaceId);
  return result.deleted;
}
