import { db, workspace, workspaceManager } from '@repo/db';
import { and, eq, exists, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core';

// Who answers a workspace's requests to join, as its owner sets it (workspace.joinRequestResponders).
export const JOIN_REQUEST_RESPONDERS = ['owner', 'managers', 'chosen'] as const;
export type JoinRequestResponders = (typeof JOIN_REQUEST_RESPONDERS)[number];

const chosenManager = alias(workspaceManager, 'chosen_manager');

// Whether the workspace_manager row answers its workspace's requests, with `workspace` joined:
// every manager, the marked ones, or the owner, who also answers while no one is marked.
function answers(): SQL {
  return or(
    eq(workspace.joinRequestResponders, 'managers'),
    and(
      eq(workspace.joinRequestResponders, 'chosen'),
      eq(workspaceManager.answersJoinRequests, true),
    ),
    and(
      eq(workspaceManager.role, 'owner'),
      or(
        ne(workspace.joinRequestResponders, 'chosen'),
        notExists(
          db
            .select({ one: sql`1` })
            .from(chosenManager)
            .where(
              and(
                eq(chosenManager.workspaceId, workspaceManager.workspaceId),
                eq(chosenManager.answersJoinRequests, true),
              ),
            ),
        ),
      ),
    ),
  )!;
}

// The people who answer the requests to join a workspace.
export async function joinRequestResponders(workspaceId: number): Promise<string[]> {
  const rows = await db
    .select({ userId: workspaceManager.userId })
    .from(workspaceManager)
    .innerJoin(workspace, eq(workspace.id, workspaceManager.workspaceId))
    .where(and(eq(workspaceManager.workspaceId, workspaceId), answers()));
  return rows.map((row) => row.userId);
}

// A condition: `userId` answers the requests to join the workspace in `workspaceId`.
export function answersJoinRequestsOf(workspaceId: AnyPgColumn, userId: string): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(workspaceManager)
      .innerJoin(workspace, eq(workspace.id, workspaceManager.workspaceId))
      .where(
        and(
          eq(workspaceManager.workspaceId, workspaceId),
          eq(workspaceManager.userId, userId),
          answers(),
        ),
      ),
  );
}
