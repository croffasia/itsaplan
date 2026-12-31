import { isDeepStrictEqual } from 'node:util';
import { db, projectAction } from '@repo/db';
import { and, eq, sql } from 'drizzle-orm';
import type { AuthUser } from '#shared/access';
import { HttpError, iso, num } from '#shared/lib';
import { listedOrder } from '#shared/reorder';
import {
  assertIssueLabels,
  getFilterableIssue,
  setIssueLabels,
  updateIssue,
} from '#modules/issues/service';
import { columnAutoAssignee, listColumns } from '#modules/columns/service';
import { getAssignmentEligibility } from '#modules/members/service';
import { getPreferences } from '#modules/user-preferences/service';
import { applyFilters } from '#modules/views/filters';
import { actionEffectValidator, type ActionEffect } from './model';
import {
  checkBlocks,
  actionOffered,
  runBlocks,
  validateBlocks,
  type ActionBlocks,
  type ActionInputs,
} from './extensions';

// Manual actions: saved macros on a project. condition is a filter set deciding
// which issues the action applies to (empty = always); effect is a partial issue
// patch; extensions are the blocks the api's extensions keep on it (./extensions.ts). The
// condition and the effect are stored verbatim and checked when the action is applied.

export interface ActionRow {
  id: number;
  projectId: number;
  name: string;
  icon: string;
  condition: unknown;
  effect: unknown;
  extensions: ActionBlocks;
  position: number;
  createdAt: string;
}

function mapAction(row: typeof projectAction.$inferSelect): ActionRow {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    icon: row.icon,
    condition: row.condition,
    effect: row.effect,
    extensions: row.extensions as ActionBlocks,
    position: num(row.position),
    createdAt: iso(row.createdAt),
  };
}

export async function listActions(projectId: number): Promise<ActionRow[]> {
  const rows = await db
    .select()
    .from(projectAction)
    .where(eq(projectAction.projectId, projectId))
    .orderBy(projectAction.position, projectAction.id);
  return rows.map(mapAction);
}

// The project's actions the extensions offer this person, for the issue quick actions.
export async function listQuickActions(projectId: number, user: AuthUser): Promise<ActionRow[]> {
  const actions = await listActions(projectId);
  const offered = await Promise.all(
    actions.map((action) => actionOffered({ projectId, user, action })),
  );
  return actions.filter((_, i) => offered[i]);
}

// New actions go to the end of the list (max position + 1). condition/effect are
// stored verbatim in the jsonb columns; each block of the extensions is checked by its
// extension, as the caller saves it.
export async function createAction(input: {
  projectId: number;
  user: AuthUser;
  name: string;
  icon?: string;
  condition?: unknown;
  effect?: unknown;
  extensions?: ActionBlocks;
}): Promise<ActionRow> {
  await validateBlocks({
    projectId: input.projectId,
    user: input.user,
    action: {
      id: null,
      name: input.name,
      condition: input.condition ?? {},
      effect: input.effect ?? {},
      extensions: input.extensions ?? {},
    },
  });
  const [{ pos }] = await db
    .select({ pos: sql<number>`COALESCE(MAX(${projectAction.position}) + 1, 0)` })
    .from(projectAction)
    .where(eq(projectAction.projectId, input.projectId));
  const [row] = await db
    .insert(projectAction)
    .values({
      projectId: input.projectId,
      name: input.name,
      icon: input.icon ?? '',
      condition: input.condition ?? {},
      effect: input.effect ?? {},
      extensions: input.extensions ?? {},
      position: Number(pos),
    })
    .returning();
  return mapAction(row);
}

export async function getAction(id: number): Promise<ActionRow | null> {
  const rows = await db.select().from(projectAction).where(eq(projectAction.id, id));
  return rows[0] ? mapAction(rows[0]) : null;
}

export async function applyAction(
  projectId: number,
  issueId: number,
  actionId: number,
  actor: AuthUser,
  confirmed: { effect: ActionEffect; extensions?: ActionBlocks; inputs?: ActionInputs },
) {
  const action = await getAction(actionId);
  if (!action || action.projectId !== projectId) throw new HttpError(404, 'Action not found');
  const effect = actionEffectValidator.safeParse(action.effect);
  if (!effect.success) throw new HttpError(400, 'Invalid action effect');
  const current = await getFilterableIssue(issueId);
  if (!current || current.projectId !== projectId) throw new HttpError(404, 'Issue not found');

  const { assigneeUserId, ...otherFields } = effect.data;
  const effective: ActionEffect = otherFields;
  if (assigneeUserId !== undefined) {
    if (
      assigneeUserId === null ||
      (await getAssignmentEligibility(projectId, assigneeUserId)) === 'assignable'
    ) {
      effective.assigneeUserId = assigneeUserId;
    }
  } else if (effective.columnId !== undefined && effective.columnId !== current.columnId) {
    const autoAssignee = await columnAutoAssignee(projectId, effective.columnId);
    if (autoAssignee) effective.assigneeUserId = autoAssignee;
  }

  const context = { projectId, user: actor, action };
  // Before the comparison, so someone the action is not offered to learns nothing of it.
  await checkBlocks({ ...context, issue: current }, confirmed.inputs);
  // The web menu offers only the actions whose condition matches, counting days in the zone of
  // the reader's preferences; a REST caller picks the action itself.
  const [columns, { timezone }] = await Promise.all([
    listColumns(projectId),
    getPreferences(actor.id),
  ]);
  if (applyFilters([current], action.condition, columns, timezone).length === 0) {
    throw new HttpError(409, 'This action does not apply to this issue.', 'ACTION_CONDITION_UNMET');
  }
  if (
    !isDeepStrictEqual(effective, confirmed.effect) ||
    !isDeepStrictEqual(action.extensions, confirmed.extensions ?? {})
  ) {
    throw new HttpError(
      409,
      'Action changes are out of date. Open the action again to review them.',
      'ACTION_EFFECT_CHANGED',
    );
  }

  const { labelIds, ...patch } = effective;
  await assertIssueLabels(projectId, labelIds);
  // An action of blocks alone changes no field, so the issue is not written.
  const writes = Object.keys(patch).length > 0 || labelIds !== undefined;
  const updated = writes
    ? await updateIssue(issueId, patch, actor.id, { skipAutoAssignee: true })
    : current;
  if (!updated) throw new HttpError(404, 'Issue not found');
  if (labelIds) {
    await setIssueLabels(projectId, issueId, labelIds, actor.id);
    updated.labelIds = labelIds;
  }
  await runBlocks({ ...context, issue: updated }, confirmed.inputs, writes);
  return updated;
}

// Updates only the provided fields. condition/effect/extensions are replaced wholesale
// (not merged), since the UI always sends the full blob. Of the extensions, only a block
// that changed is checked, as the one saving it.
export async function updateAction(
  id: number,
  user: AuthUser,
  patch: {
    name?: string;
    icon?: string;
    condition?: unknown;
    effect?: unknown;
    extensions?: ActionBlocks;
  },
): Promise<ActionRow | null> {
  const set: Partial<typeof projectAction.$inferInsert> = {};
  if (patch.extensions !== undefined) {
    const saved = await getAction(id);
    if (!saved) return null;
    const action = {
      id,
      name: patch.name ?? saved.name,
      condition: patch.condition ?? saved.condition,
      effect: patch.effect ?? saved.effect,
      extensions: patch.extensions,
    };
    await validateBlocks({ projectId: saved.projectId, user, action }, saved.extensions);
    set.extensions = patch.extensions;
  }
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.icon !== undefined) set.icon = patch.icon;
  if (patch.condition !== undefined) set.condition = patch.condition;
  if (patch.effect !== undefined) set.effect = patch.effect;
  if (Object.keys(set).length === 0) return getAction(id);
  const [row] = await db.update(projectAction).set(set).where(eq(projectAction.id, id)).returning();
  return row ? mapAction(row) : null;
}

export async function deleteAction(id: number): Promise<void> {
  await db.delete(projectAction).where(eq(projectAction.id, id));
}

// Sets each action's position to its index in orderedIds, so the order the UI sends is
// stored exactly. Ids not on the project are ignored.
export async function reorderActions(
  projectId: number,
  orderedIds: number[],
): Promise<ActionRow[]> {
  const { position, listed } = listedOrder(projectAction.id, orderedIds);
  await db
    .update(projectAction)
    .set({ position })
    .where(and(listed, eq(projectAction.projectId, projectId)));
  return listActions(projectId);
}
