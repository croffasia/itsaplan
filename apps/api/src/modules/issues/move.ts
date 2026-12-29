import {
  db,
  agentRun,
  customField,
  customFieldOption,
  cycle,
  issue,
  issueFieldMember,
  issueFieldOption,
  issueFieldValue,
  issueKeyAlias,
  issueLabel,
  issueLink,
  issueType,
  issueWatcher,
  initiative,
  label,
  notification,
  lockIssueTree,
  project as projectTable,
  projectColumn,
  projectDocumentIssue,
  projectMember,
  subtreeIds,
} from '@repo/db';
import { and, asc, eq, inArray, isNotNull, isNull, notInArray, or, sql } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import type { ProjectRow } from '#modules/projects/service';
import { assertWipLimit } from '#modules/columns/service';
import { getIssue, recordParentChange, type IssueRow } from './service';
import { recordActivity, textSide } from './activity';
import { checklistGateBreach } from './checklists';
import { recordStatusChange } from './status-history';
import { recordCycleChange } from './cycle-history';
import { emitIssueEvent } from './webhook-payload';
import { queueStatusRuns } from '#modules/agents/schedules/issue-runs';
import { cancelMovedApprovals } from '#modules/agents/approvals/decide';
import { emitRunsCanceled } from '#modules/agents/core/run-finished';
import { reachableFromProject } from '#modules/initiatives/access';

// Moves an issue, with its subtasks at every level, to another project of the same
// team. Column, type, labels and custom fields belong to one project, so they are
// matched by name in the target and dropped when there is no match. Links and
// documents must stay inside one project, so those that reach an issue left behind
// are removed. A cycle of the team stays while the target has cycles on; a cycle of the
// source project is dropped. An initiative stays when the person could link it in the
// target project, so a move does not show it to the target's readers otherwise.
export async function moveIssue(
  issueId: number,
  target: ProjectRow,
  columnId: number | undefined,
  actorUserId: string,
  headers?: Headers,
): Promise<IssueRow> {
  const [root] = await db
    .select({ id: issue.id, projectId: issue.projectId, parentId: issue.parentId })
    .from(issue)
    .where(and(eq(issue.id, issueId), isNull(issue.deletedAt)));
  if (!root) throw new HttpError(404, 'Issue not found');
  if (root.projectId === target.id)
    throw new HttpError(400, 'The issue is already in this project');
  const [source] = await db
    .select({ key: projectTable.key, teamId: projectTable.teamId })
    .from(projectTable)
    .where(eq(projectTable.id, root.projectId));
  if (source.teamId !== target.teamId)
    throw new HttpError(400, 'An issue can only move to a project of the same team');

  const subtree = await subtreeIds([issueId]);
  const moved = await db
    .select({
      id: issue.id,
      parentId: issue.parentId,
      sequenceNumber: issue.sequenceNumber,
      cycleId: issue.cycleId,
      initiativeId: issue.initiativeId,
      assigneeUserId: issue.assigneeUserId,
      delegateUserId: issue.delegateUserId,
      columnName: projectColumn.name,
      stateType: projectColumn.stateType,
      typeName: issueType.name,
    })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(issueType, eq(issueType.id, issue.typeId))
    .where(inArray(issue.id, subtree))
    .orderBy(sql`${issue.id} <> ${issueId}`, asc(issue.sequenceNumber));
  const movedIds = moved.map((r) => r.id);

  const columns = await db
    .select({ id: projectColumn.id, name: projectColumn.name, stateType: projectColumn.stateType })
    .from(projectColumn)
    .where(eq(projectColumn.projectId, target.id))
    .orderBy(asc(projectColumn.position));
  if (columns.length === 0) throw new HttpError(400, 'The target project has no columns');
  if (columnId !== undefined && !columns.some((c) => c.id === columnId))
    throw new HttpError(400, 'Column must belong to the target project');
  const mapColumn = (name: string, stateType: string) =>
    (
      columns.find((c) => c.name === name) ??
      columns.find((c) => c.stateType === stateType) ??
      columns[0]
    ).id;

  const types = await db
    .select({ id: issueType.id, name: issueType.name, isDefault: issueType.isDefault })
    .from(issueType)
    .where(eq(issueType.projectId, target.id));
  const defaultTypeId = types.find((t) => t.isDefault)?.id ?? null;
  const mapType = (name: string | null) => types.find((t) => t.name === name)?.id ?? defaultTypeId;

  const members = new Set(
    (
      await db
        .select({ userId: projectMember.userId })
        .from(projectMember)
        .where(eq(projectMember.projectId, target.id))
    ).map((r) => r.userId),
  );
  const member = (userId: string | null) => (userId && members.has(userId) ? userId : null);

  const linked = [
    ...new Set(moved.flatMap((r) => (r.initiativeId == null ? [] : [r.initiativeId]))),
  ];
  const keptInitiatives = new Set(
    linked.length > 0 && target.initiativesEnabled
      ? (
          await db
            .select({ id: initiative.id })
            .from(initiative)
            .where(
              and(
                inArray(initiative.id, linked),
                await reachableFromProject(target.id, actorUserId, headers),
              ),
            )
        ).map((r) => r.id)
      : [],
  );
  const keptInitiative = (id: number | null) => (id != null && keptInitiatives.has(id) ? id : null);

  const planned = [...new Set(moved.flatMap((r) => (r.cycleId == null ? [] : [r.cycleId])))];
  const teamCycles = new Set(
    planned.length > 0 && target.cyclesEnabled
      ? (
          await db
            .select({ id: cycle.id })
            .from(cycle)
            .where(and(inArray(cycle.id, planned), isNotNull(cycle.teamId)))
        ).map((r) => r.id)
      : [],
  );
  const keptCycle = (id: number | null) => (id != null && teamCycles.has(id) ? id : null);

  const plans = moved.map((r) => ({
    ...r,
    newColumnId:
      r.id === issueId && columnId !== undefined ? columnId : mapColumn(r.columnName, r.stateType),
    newTypeId: mapType(r.typeName),
  }));
  const perColumn = new Map<number, number[]>();
  for (const p of plans) {
    const bucket = perColumn.get(p.newColumnId);
    if (bucket) bucket.push(p.id);
    else perColumn.set(p.newColumnId, [p.id]);
  }
  for (const [id, ids] of perColumn) {
    await assertWipLimit(id, ids.length);
    const gate = await checklistGateBreach(target.id, ids, id);
    if (gate) throw gate;
  }

  const labels = await mapLabels(movedIds, target.id);
  const fields = await mapFields(movedIds, target.id);

  const canceledRuns = await db.transaction(async (tx) => {
    // Everything above was read without a lock. A concurrent move of the same issue, or
    // a subtask added since, would otherwise write over that state.
    await lockIssueTree(tx, root.projectId);
    const [locked] = await tx
      .select({ projectId: issue.projectId })
      .from(issue)
      .where(and(eq(issue.id, issueId), isNull(issue.deletedAt)))
      .for('update');
    const current = await subtreeIds([issueId], tx);
    if (
      locked?.projectId !== root.projectId ||
      current.length !== movedIds.length ||
      current.some((id) => !movedIds.includes(id))
    )
      throw new HttpError(409, 'The issue changed while it was being moved; try again');

    const [seqRow] = await tx
      .update(projectTable)
      .set({ nextSequence: sql`next_sequence + ${moved.length}` })
      .where(eq(projectTable.id, target.id))
      .returning({ first: sql<number>`next_sequence - ${moved.length}` });
    await tx.insert(issueKeyAlias).values(
      moved.map((r) => ({
        projectId: root.projectId,
        sequenceNumber: r.sequenceNumber,
        issueId: r.id,
      })),
    );
    for (const [i, p] of plans.entries()) {
      const [posRow] = await tx
        .select({ pos: sql<number>`COALESCE(MAX(${issue.position}), 0) + 1000` })
        .from(issue)
        .where(eq(issue.columnId, p.newColumnId));
      await tx
        .update(issue)
        .set({
          projectId: target.id,
          sequenceNumber: Number(seqRow.first) + i,
          columnId: p.newColumnId,
          typeId: p.newTypeId,
          parentId: p.id === issueId ? null : p.parentId,
          cycleId: keptCycle(p.cycleId),
          initiativeId: keptInitiative(p.initiativeId),
          assigneeUserId: member(p.assigneeUserId),
          delegateUserId: member(p.delegateUserId),
          position: Number(posRow.pos),
          updatedAt: sql`now()`,
        })
        .where(eq(issue.id, p.id));
    }

    await tx
      .update(issue)
      .set({ parentId: null })
      .where(
        and(
          eq(issue.projectId, root.projectId),
          inArray(issue.parentId, movedIds),
          isNotNull(issue.deletedAt),
        ),
      );

    await tx.delete(issueLabel).where(inArray(issueLabel.issueId, movedIds));
    if (labels.length) await tx.insert(issueLabel).values(labels);

    await tx.delete(issueFieldOption).where(inArray(issueFieldOption.issueId, movedIds));
    if (fields.options.length) await tx.insert(issueFieldOption).values(fields.options);
    // Like a member field's one person, the people a multi_member field holds stay only
    // where they are members of the target project.
    await tx.delete(issueFieldMember).where(inArray(issueFieldMember.issueId, movedIds));
    const people = fields.members.filter((m) => member(m.userId));
    if (people.length) await tx.insert(issueFieldMember).values(people);
    for (const v of fields.values) {
      if (v.fieldId === null) {
        await tx.delete(issueFieldValue).where(eq(issueFieldValue.id, v.id));
      } else {
        await tx
          .update(issueFieldValue)
          .set({
            fieldId: v.fieldId,
            ...(v.valueUserId ? { valueUserId: member(v.valueUserId) } : {}),
          })
          .where(eq(issueFieldValue.id, v.id));
      }
    }

    await tx
      .delete(issueLink)
      .where(
        or(
          and(
            inArray(issueLink.sourceIssueId, movedIds),
            notInArray(issueLink.targetIssueId, movedIds),
          ),
          and(
            inArray(issueLink.targetIssueId, movedIds),
            notInArray(issueLink.sourceIssueId, movedIds),
          ),
        ),
      );
    await tx.delete(projectDocumentIssue).where(inArray(projectDocumentIssue.issueId, movedIds));
    await tx
      .delete(issueWatcher)
      .where(
        and(inArray(issueWatcher.issueId, movedIds), notInArray(issueWatcher.userId, [...members])),
      );
    // The inbox reads the project from the notification and the number from the issue.
    await tx
      .update(notification)
      .set({ projectId: target.id })
      .where(inArray(notification.issueId, movedIds));
    return tx
      .update(agentRun)
      .set({ status: 'canceled', executionStartedAt: null, finishedAt: sql`now()` })
      .where(and(inArray(agentRun.issueId, movedIds), eq(agentRun.status, 'pending')))
      .returning({ id: agentRun.id });
  });
  await emitRunsCanceled(
    canceledRuns.map((run) => run.id),
    actorUserId,
  );
  await cancelMovedApprovals({ issueIds: movedIds }, actorUserId);

  for (const p of plans) {
    await recordStatusChange([p.id], p.newColumnId);
    await recordCycleChange(p.id, p.cycleId, keptCycle(p.cycleId));
    const after = (await getIssue(p.id))!;
    await recordActivity(
      p.id,
      [
        {
          action: 'moved',
          from: textSide(`${source.key}-${p.sequenceNumber}`),
          to: textSide(after.identifier),
        },
      ],
      actorUserId,
    );
    if (p.id === issueId && p.parentId !== null)
      await recordParentChange(p.id, p.parentId, null, actorUserId);
    await emitIssueEvent('issue.updated', after, actorUserId);
    await queueStatusRuns([p.id], p.newColumnId, actorUserId);
  }
  return (await getIssue(issueId))!;
}

// The target project's labels the moved issues carry, matched by name.
async function mapLabels(
  issueIds: number[],
  targetProjectId: number,
): Promise<{ issueId: number; labelId: number }[]> {
  const targetLabel = db
    .select({ id: label.id, name: label.name })
    .from(label)
    .where(eq(label.projectId, targetProjectId))
    .as('target_label');
  return db
    .select({ issueId: issueLabel.issueId, labelId: targetLabel.id })
    .from(issueLabel)
    .innerJoin(label, eq(label.id, issueLabel.labelId))
    .innerJoin(targetLabel, eq(targetLabel.name, label.name))
    .where(inArray(issueLabel.issueId, issueIds));
}

// Each custom field value of the moved issues paired with the target field of the
// same name and kind (null when there is none, or when another value of the issue
// already took it), and the select options re-pointed at the target field's option of
// the same value.
async function mapFields(issueIds: number[], targetProjectId: number) {
  const targetFields = await db
    .select({ id: customField.id, name: customField.name, fieldType: customField.fieldType })
    .from(customField)
    .where(eq(customField.projectId, targetProjectId));
  const findField = (name: string, fieldType: string) =>
    targetFields.find((f) => f.name === name && f.fieldType === fieldType)?.id ?? null;

  const valueRows = await db
    .select({
      id: issueFieldValue.id,
      issueId: issueFieldValue.issueId,
      name: customField.name,
      fieldType: customField.fieldType,
      valueUserId: issueFieldValue.valueUserId,
    })
    .from(issueFieldValue)
    .innerJoin(customField, eq(customField.id, issueFieldValue.fieldId))
    .where(inArray(issueFieldValue.issueId, issueIds));
  const taken = new Set<string>();
  const values = valueRows.map((v) => {
    const fieldId = findField(v.name, v.fieldType);
    const key = `${v.issueId}:${fieldId}`;
    if (fieldId === null || taken.has(key)) return { ...v, fieldId: null };
    taken.add(key);
    return { ...v, fieldId };
  });

  const optionRows = await db
    .select({
      issueId: issueFieldOption.issueId,
      name: customField.name,
      fieldType: customField.fieldType,
      value: customFieldOption.value,
    })
    .from(issueFieldOption)
    .innerJoin(customField, eq(customField.id, issueFieldOption.fieldId))
    .innerJoin(customFieldOption, eq(customFieldOption.id, issueFieldOption.optionId))
    .where(inArray(issueFieldOption.issueId, issueIds));
  const targetFieldIds = targetFields.map((f) => f.id);
  const targetOptions = targetFieldIds.length
    ? await db
        .select({
          id: customFieldOption.id,
          fieldId: customFieldOption.fieldId,
          value: customFieldOption.value,
        })
        .from(customFieldOption)
        .where(inArray(customFieldOption.fieldId, targetFieldIds))
    : [];
  const seen = new Set<string>();
  const options = optionRows.flatMap((o) => {
    const fieldId = findField(o.name, o.fieldType);
    const option = targetOptions.find((t) => t.fieldId === fieldId && t.value === o.value);
    if (fieldId === null || !option) return [];
    const key = `${o.issueId}:${option.id}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ issueId: o.issueId, fieldId, optionId: option.id }];
  });

  const memberRows = await db
    .select({
      issueId: issueFieldMember.issueId,
      name: customField.name,
      fieldType: customField.fieldType,
      userId: issueFieldMember.userId,
    })
    .from(issueFieldMember)
    .innerJoin(customField, eq(customField.id, issueFieldMember.fieldId))
    .where(inArray(issueFieldMember.issueId, issueIds));
  const placed = new Set<string>();
  const members = memberRows.flatMap((m) => {
    const fieldId = findField(m.name, m.fieldType);
    const key = `${m.issueId}:${fieldId}:${m.userId}`;
    if (fieldId === null || placed.has(key)) return [];
    placed.add(key);
    return [{ issueId: m.issueId, fieldId, userId: m.userId }];
  });
  return { values, options, members };
}
