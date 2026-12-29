import {
  agentSchedule,
  agentSkill,
  agentSkillLink,
  aiAgent,
  customField,
  cycle,
  db,
  documentAsset,
  documentComment,
  initiative,
  issue,
  issueActivity,
  issueAttachment,
  issueChecklist,
  issueChecklistItem,
  issueFieldValue,
  issueLabel,
  issueTemplate,
  issueType,
  issueWorklog,
  label,
  labelGroup,
  noteBoard,
  project,
  projectAction,
  projectColumn,
  projectDashboard,
  projectDocument,
  projectMember,
  projectTemplate,
  projectView,
  team,
  teamInvite,
  teamRole,
  user,
  webhook,
} from '@repo/db';
import { and, eq, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { HttpError, numOrNull, PG_INT_MAX } from '#shared/lib';
import { documentVisibleTo } from '#modules/documents/access';
import { assertDeletable } from '#modules/documents/service';
import { noteBoardVisibleTo } from '#modules/note-boards/service';
import { agentsForCaller, getAgentById } from '../core/service';
import { issueName } from './refs';
import type {
  LoadedSubject,
  NoteChange,
  SubjectCard,
  SubjectContent,
  SubjectEffect,
  SubjectReach,
  SubjectSource,
  SubjectSubtask,
} from './subjects';

// How each kind of object is read for the card of a request, by its place in an address of the
// api. An agent names the object by its id, so one outside the agent's own reach is left out,
// unless the guard of its route already refuses the call.

type LoadOne<Id> = (
  id: Id,
  reach: SubjectReach,
  args: Record<string, unknown>,
  effect: SubjectEffect,
) => Promise<LoadedSubject | undefined>;

function source<Id extends number | string>(kind: string, one: LoadOne<Id>): SubjectSource {
  return {
    kind,
    load: async (ids, reach, ...call) =>
      (await Promise.all(ids.map((id) => one(id as Id, reach, ...call)))).filter((it) => !!it),
  };
}

const TEXT = 600;
const start = (text: string | null) => text?.trim().slice(0, TEXT) || undefined;

const content = (of: string, count: number, stays?: boolean): SubjectContent[] =>
  count > 0 ? [{ of, count, ...(stays ? { stays } : {}) }] : [];

const personFields = { id: user.id, name: user.name, image: user.image };
const stateFields = {
  name: projectColumn.name,
  type: projectColumn.stateType,
  color: projectColumn.color,
};

// The issues of an initiative or a cycle by how far they are.
async function progressOf(where: SQL) {
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      completed: sql<number>`(count(*) filter (where ${projectColumn.stateType} = 'completed'))::int`,
      canceled: sql<number>`(count(*) filter (where ${projectColumn.stateType} = 'canceled'))::int`,
    })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(and(where, isNull(issue.archivedAt), isNull(issue.deletedAt)));
  return row;
}

// How many issues or pages are under one: right under it, or at any depth with `all`.
async function under(
  table: typeof issue | typeof projectDocument,
  id: number,
  all: boolean,
): Promise<number> {
  const active = table === issue ? isNull(issue.deletedAt) : undefined;
  if (!all) return db.$count(table, and(eq(table.parentId, id), active));
  const activeSql = table === issue ? sql`and deleted_at is null` : sql``;
  const activeChildSql = table === issue ? sql`where child.deleted_at is null` : sql``;
  const [tree] = await db.execute<{ count: number }>(sql`
    with recursive tree as (
      select id from ${table} where parent_id = ${id} ${activeSql}
      union
      select child.id from ${table} child join tree on child.parent_id = tree.id ${activeChildSql}
    )
    select count(*)::int as count from tree`);
  return tree.count;
}

const SHOWN_SUBTASKS = 10;

async function subtasksOf(issueId: number): Promise<SubjectSubtask[]> {
  const rows = await db
    .select({
      id: issue.id,
      name: issue.title,
      projectKey: project.key,
      number: issue.sequenceNumber,
      state: stateFields,
      person: personFields,
      priority: issue.priority,
    })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(user, eq(user.id, issue.assigneeUserId))
    .where(and(eq(issue.parentId, issueId), isNull(issue.deletedAt)))
    .orderBy(issue.sequenceNumber)
    .limit(SHOWN_SUBTASKS);
  return rows.map(({ projectKey, number, ...row }) => ({ ...row, key: `${projectKey}-${number}` }));
}

const issues = source<number>('issue', async (id, { projects }, args, effect) => {
  const [row] = await db
    .select({
      issue,
      key: project.key,
      state: stateFields,
      type: issueType.name,
      person: personFields,
    })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(issueType, eq(issueType.id, issue.typeId))
    .leftJoin(user, eq(user.id, issue.assigneeUserId))
    .where(and(eq(issue.id, id), inArray(issue.projectId, projects), isNull(issue.deletedAt)));
  if (!row) return undefined;
  const { issue: one } = row;
  const isLeaving = effect === 'delete' || effect === 'archive';
  const [subtaskCount, subtasks, comments, files, labels] = await Promise.all([
    under(issue, id, args.subtasks === 'cascade'),
    isLeaving ? subtasksOf(id) : [],
    db.$count(
      issueActivity,
      and(
        eq(issueActivity.issueId, id),
        eq(issueActivity.kind, 'comment'),
        isNull(issueActivity.deletedAt),
      ),
    ),
    db.$count(
      issueAttachment,
      and(eq(issueAttachment.issueId, id), isNull(issueAttachment.deletedAt)),
    ),
    Array.isArray(args.labelIds)
      ? db
          .select({ id: issueLabel.labelId })
          .from(issueLabel)
          .where(eq(issueLabel.issueId, id))
          .orderBy(issueLabel.labelId)
      : [],
  ]);
  const labelIds = labels.map((it) => it.id);
  const given = new Set([args.labelIds].flat() as number[]);
  const sameLabels = given.size === labelIds.length && labelIds.every((it) => given.has(it));
  return {
    card: {
      id,
      name: one.title,
      key: `${row.key}-${one.sequenceNumber}`,
      state: row.state,
      place: row.type ?? undefined,
      person: row.person,
      priority: one.priority,
      end: one.dueDate,
      text: start(one.description),
      contents: [
        ...content('subtasks', subtaskCount, 'subtasks' in args && args.subtasks !== 'cascade'),
        ...content('comments', comments),
        ...content('files', files),
      ],
      ...(subtasks.length > 0 && { subtasks }),
    },
    values: {
      title: one.title,
      description: one.description,
      columnId: one.columnId,
      typeId: one.typeId,
      parentId: one.parentId,
      initiativeId: one.initiativeId,
      cycleId: one.cycleId,
      assigneeUserId: one.assigneeUserId,
      delegateUserId: one.delegateUserId,
      priority: one.priority,
      estimatePoints: numOrNull(one.estimatePoints),
      estimateMinutes: one.estimateMinutes,
      startDate: one.startDate,
      dueDate: one.dueDate,
      // The same labels in another order are not a change.
      labelIds: sameLabels ? args.labelIds : labelIds,
    },
  };
});

const parentPage = alias(projectDocument, 'subject_parent_page');

const documents = source<number>('document', async (id, { userId }, args, effect) => {
  const [row] = await db
    .select({ page: projectDocument, person: personFields, parent: parentPage.title })
    .from(projectDocument)
    .leftJoin(user, eq(user.id, projectDocument.ownerUserId))
    .leftJoin(
      parentPage,
      and(eq(parentPage.id, projectDocument.parentId), eq(parentPage.isPrivate, false)),
    )
    .where(and(eq(projectDocument.id, id), documentVisibleTo(userId)));
  if (!row) return undefined;
  const { page } = row;
  // Nobody is asked to approve what the api would then refuse.
  if (effect === 'delete') assertDeletable(page, Number(args.version));
  const [pages, comments, files] = await Promise.all([
    under(projectDocument, id, effect === 'archive'),
    db.$count(documentComment, eq(documentComment.documentId, id)),
    db.$count(documentAsset, eq(documentAsset.documentId, id)),
  ]);
  // A request is read by people a private page is not shared with, so its text is left out.
  const text = page.isPrivate ? undefined : start(page.content);
  return {
    card: {
      id,
      name: page.title,
      projectId: page.projectId,
      icon: page.icon,
      place: row.parent ?? undefined,
      person: row.person,
      text,
      contents: [
        ...content('pages', pages, effect === 'delete'),
        ...content('comments', comments),
        ...content('files', files),
      ],
    },
    values: {
      title: page.title,
      ...(page.isPrivate ? {} : { content: page.content }),
      icon: page.icon,
      cover: page.cover,
      parentId: page.parentId,
      fullWidth: page.fullWidth,
    },
  };
});

type CanvasNode = {
  id?: string;
  position?: { x?: number; y?: number };
  width?: number;
  height?: number;
  data?: { title?: string; body?: string; color?: string };
};

const NOTES = 80;

function nodesOf(canvas: unknown): CanvasNode[] {
  const nodes = (canvas as { nodes?: unknown } | null)?.nodes;
  return Array.isArray(nodes) ? nodes : [];
}

// The lines between the notes, each by the two it joins.
function linesOf(canvas: unknown): Set<string> {
  const edges = (canvas as { edges?: unknown } | null)?.edges;
  const lines = Array.isArray(edges) ? (edges as { source?: string; target?: string }[]) : [];
  return new Set(lines.map(({ source, target }) => `${source} ${target}`));
}

function notesOf(canvas: unknown): SubjectCard['notes'] {
  return nodesOf(canvas)
    .slice(0, NOTES)
    .map((node) => [
      Math.round(Number(node.position?.x) || 0),
      Math.round(Number(node.position?.y) || 0),
      Math.round(Number(node.width) || 260),
      Math.round(Number(node.height) || 220),
      String(node.data?.color ?? ''),
    ]);
}

const noteText = ({ data }: CanvasNode) =>
  [data?.title, data?.body]
    .map((text) => String(text ?? '').trim())
    .filter(Boolean)
    .join('\n');

const SHOWN_NOTES = 20;

function noteChangesOf(current: unknown, next: unknown): NoteChange[] {
  const old = new Map(nodesOf(current).map((node) => [node.id, node]));
  const kept = new Set<CanvasNode['id']>();
  const added: CanvasNode[] = [];
  const changed: CanvasNode[] = [];
  for (const node of nodesOf(next)) {
    const was = old.get(node.id);
    kept.add(node.id);
    if (!was) added.push(node);
    else if (noteText(was) !== noteText(node) || was.data?.color !== node.data?.color) {
      changed.push(node);
    }
  }
  const removed = [...old.values()].filter(({ id }) => !kept.has(id));
  const [lines, nextLines] = [linesOf(current), linesOf(next)];
  const lineChange = (kind: NoteChange['kind'], from: Set<string>, to: Set<string>) => ({
    kind,
    count: [...to].filter((line) => !from.has(line)).length,
    texts: [],
  });
  const told = (kind: NoteChange['kind'], nodes: CanvasNode[]) => ({
    kind,
    count: nodes.length,
    texts: nodes
      .slice(0, SHOWN_NOTES)
      .map(noteText)
      .filter(Boolean)
      .map((text) => (text.length > TEXT ? `${text.slice(0, TEXT)}…` : text)),
  });
  return [
    told('added', added),
    told('changed', changed),
    told('removed', removed),
    lineChange('linked', lines, nextLines),
    lineChange('unlinked', nextLines, lines),
  ].filter(({ count }) => count > 0);
}

const noteBoards = source<number>('noteBoard', async (id, { userId, projects }, args) => {
  const [row] = await db
    .select({ board: noteBoard, person: personFields })
    .from(noteBoard)
    .leftJoin(user, eq(user.id, noteBoard.createdByUserId))
    .where(
      and(eq(noteBoard.id, id), inArray(noteBoard.projectId, projects), noteBoardVisibleTo(userId)),
    );
  if (!row) return undefined;
  const { board } = row;
  // Those who read the request may not see a private canvas, so its notes are only counted.
  const isPrivate = board.ownerUserId !== null;
  const changes = args.canvas === undefined ? [] : noteChangesOf(board.canvas, args.canvas);
  return {
    card: {
      id,
      name: board.name,
      person: row.person,
      notes: isPrivate ? [] : notesOf(args.canvas ?? board.canvas),
      noteChanges: isPrivate ? changes.map((change) => ({ ...change, texts: [] })) : changes,
      contents: content('notes', nodesOf(board.canvas).length),
    },
    // The card tells what the canvas of the call changes, so the argument is not told again.
    values: { name: board.name, canvas: args.canvas },
  };
});

const initiatives = source<number>('initiative', async (id) => {
  const [row] = await db
    .select({ initiative, person: personFields })
    .from(initiative)
    .leftJoin(user, eq(user.id, initiative.ownerUserId))
    .where(eq(initiative.id, id));
  if (!row) return undefined;
  const { initiative: one } = row;
  const [progress, comments] = await Promise.all([
    progressOf(eq(issue.initiativeId, id)),
    db.$count(
      issueActivity,
      and(eq(issueActivity.initiativeId, id), eq(issueActivity.kind, 'comment')),
    ),
  ]);
  return {
    card: {
      id,
      name: one.title,
      person: row.person,
      priority: one.priority,
      start: one.startDate,
      end: one.targetDate,
      text: start(one.description),
      progress,
      contents: [...content('items', progress.total, true), ...content('comments', comments)],
    },
    values: {
      title: one.title,
      description: one.description,
      teamId: one.teamId,
      status: one.status,
      ownerUserId: one.ownerUserId,
      priority: one.priority,
      startDate: one.startDate,
      targetDate: one.targetDate,
    },
  };
});

const cycles = source<number>('cycle', async (id) => {
  const [one] = await db.select().from(cycle).where(eq(cycle.id, id));
  if (!one) return undefined;
  const progress = await progressOf(eq(issue.cycleId, id));
  return {
    card: {
      id,
      name: one.name,
      start: one.startDate,
      end: one.endDate,
      text: start(one.goal),
      progress,
      contents: content('items', progress.total, true),
    },
    values: { name: one.name, goal: one.goal, startDate: one.startDate, endDate: one.endDate },
  };
});

const projects = source<number>('project', async (id, reach) => {
  if (!reach.projects.includes(id)) return undefined;
  const [one] = await db.select().from(project).where(eq(project.id, id));
  if (!one) return undefined;
  const [items, pages, canvases, members] = await Promise.all([
    db.$count(issue, eq(issue.projectId, id)),
    db.$count(projectDocument, eq(projectDocument.projectId, id)),
    db.$count(noteBoard, eq(noteBoard.projectId, id)),
    db.$count(projectMember, eq(projectMember.projectId, id)),
  ]);
  return {
    card: {
      id,
      name: one.name,
      key: one.key,
      text: start(one.description),
      contents: [
        ...content('items', items),
        ...content('pages', pages),
        ...content('canvases', canvases),
        ...content('members', members, true),
      ],
    },
    values: { name: one.name, key: one.key, description: one.description },
  };
});

const comments = source<number>('comment', async (id, reach) => {
  const [row] = await db
    .select({
      body: issueActivity.body,
      actorName: issueActivity.actorName,
      person: personFields,
      projectId: issue.projectId,
      issue: issueName,
      initiative: initiative.title,
    })
    .from(issueActivity)
    .leftJoin(user, eq(user.id, issueActivity.actorUserId))
    .leftJoin(issue, eq(issue.id, issueActivity.issueId))
    .leftJoin(project, eq(project.id, issue.projectId))
    .leftJoin(initiative, eq(initiative.id, issueActivity.initiativeId))
    .where(
      and(
        eq(issueActivity.id, id),
        eq(issueActivity.kind, 'comment'),
        isNull(issueActivity.deletedAt),
        or(isNull(issueActivity.issueId), isNull(issue.deletedAt)),
      ),
    );
  if (!row || (row.projectId !== null && !reach.projects.includes(row.projectId))) return undefined;
  return {
    card: {
      id,
      name: row.person?.name ?? row.actorName ?? '',
      person: row.person,
      text: start(row.body),
      place: row.initiative ?? row.issue,
      contents: content(
        'replies',
        await db.$count(
          issueActivity,
          and(eq(issueActivity.replyToId, id), isNull(issueActivity.deletedAt)),
        ),
      ),
    },
    values: { body: row.body },
  };
});

const documentComments = source<string>('comment', async (id, { userId }) => {
  const [row] = await db
    .select({
      body: documentComment.body,
      title: projectDocument.title,
      isPrivate: projectDocument.isPrivate,
      person: personFields,
    })
    .from(documentComment)
    .innerJoin(projectDocument, eq(projectDocument.id, documentComment.documentId))
    .leftJoin(user, eq(user.id, documentComment.authorId))
    .where(and(sql`${documentComment.id}::text = ${id}`, documentVisibleTo(userId)));
  if (!row) return undefined;
  return {
    card: {
      id,
      name: row.person?.name ?? '',
      person: row.person,
      place: row.title,
      ...(row.isPrivate ? {} : { text: start(row.body) }),
      contents: content(
        'replies',
        await db.$count(documentComment, sql`${documentComment.parentId}::text = ${id}`),
      ),
    },
    values: row.isPrivate ? {} : { body: row.body },
  };
});

const attachments = source<string>('file', async (id, { projects: reached }) => {
  const [row] = await db
    .select({ name: issueAttachment.filename, bytes: issueAttachment.sizeBytes, place: issueName })
    .from(issueAttachment)
    .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(
      and(
        sql`${issueAttachment.publicId}::text = ${id}`,
        inArray(issue.projectId, reached),
        isNull(issueAttachment.deletedAt),
        isNull(issue.deletedAt),
      ),
    );
  return row && { card: { id, ...row } };
});

const documentAssets = source<string>('file', async (id, { userId }) => {
  const [row] = await db
    .select({
      name: documentAsset.filename,
      bytes: documentAsset.sizeBytes,
      place: projectDocument.title,
      person: personFields,
    })
    .from(documentAsset)
    .innerJoin(projectDocument, eq(projectDocument.id, documentAsset.documentId))
    .leftJoin(user, eq(user.id, documentAsset.uploadedByUserId))
    .where(and(sql`${documentAsset.publicId}::text = ${id}`, documentVisibleTo(userId)));
  return row && { card: { id, ...row } };
});

const checklists = source<number>('checklist', async (id, { projects: reached }) => {
  const [row] = await db
    .select({ title: issueChecklist.title, place: issueName })
    .from(issueChecklist)
    .innerJoin(issue, eq(issue.id, issueChecklist.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(
      and(eq(issueChecklist.id, id), inArray(issue.projectId, reached), isNull(issue.deletedAt)),
    );
  if (!row) return undefined;
  const items = eq(issueChecklistItem.checklistId, id);
  const [total, completed] = await Promise.all([
    db.$count(issueChecklistItem, items),
    db.$count(issueChecklistItem, and(items, eq(issueChecklistItem.done, true))),
  ]);
  return {
    card: {
      id,
      name: row.title,
      place: row.place,
      progress: { total, completed, canceled: 0 },
      contents: content('checkItems', total),
    },
    values: { title: row.title },
  };
});

const checklistItems = source<number>('checklist', async (id, { projects: reached }) => {
  const [row] = await db
    .select({
      content: issueChecklistItem.content,
      done: issueChecklistItem.done,
      place: issueName,
    })
    .from(issueChecklistItem)
    .innerJoin(issueChecklist, eq(issueChecklist.id, issueChecklistItem.checklistId))
    .innerJoin(issue, eq(issue.id, issueChecklist.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(
      and(
        eq(issueChecklistItem.id, id),
        inArray(issue.projectId, reached),
        isNull(issue.deletedAt),
      ),
    );
  return (
    row && {
      card: { id, name: row.content, place: row.place },
      values: { content: row.content, done: row.done },
    }
  );
});

const worklogs = source<number>('worklog', async (id, { projects: reached }) => {
  const [row] = await db
    .select({ log: issueWorklog, name: issueName, person: personFields })
    .from(issueWorklog)
    .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .leftJoin(user, eq(user.id, issueWorklog.userId))
    .where(
      and(eq(issueWorklog.id, id), inArray(issue.projectId, reached), isNull(issue.deletedAt)),
    );
  if (!row) return undefined;
  const { minutes, spentOn, note } = row.log;
  return {
    card: { id, name: row.name, person: row.person, minutes, end: spentOn, text: start(note) },
    values: { minutes, spentOn, note },
  };
});

const columns = source<number>('column', async (id, { projects: reached }, args) => {
  const [one] = await db
    .select()
    .from(projectColumn)
    .where(and(eq(projectColumn.id, id), inArray(projectColumn.projectId, reached)));
  if (!one) return undefined;
  const { name, stateType, color, wipLimit, wipMode, autoAssignUserId } = one;
  const items = await db.$count(issue, and(eq(issue.columnId, id), isNull(issue.deletedAt)));
  return {
    card: {
      id,
      name,
      state: { name: '', type: stateType, color },
      contents: content('items', items, args.mode === 'move'),
    },
    values: { name, stateType, color, wipLimit, wipMode, autoAssignUserId },
  };
});

const labels = source<number>('label', async (id, { projects: reached }) => {
  const [row] = await db
    .select({ label, group: labelGroup.name })
    .from(label)
    .leftJoin(labelGroup, eq(labelGroup.id, label.groupId))
    .where(and(eq(label.id, id), inArray(label.projectId, reached)));
  if (!row) return undefined;
  const { name, color, groupId } = row.label;
  const items = await db.$count(issueLabel, eq(issueLabel.labelId, id));
  return {
    card: {
      id,
      name,
      color,
      place: row.group ?? undefined,
      contents: content('items', items, true),
    },
    values: { name, color, groupId },
  };
});

const labelGroups = source<number>('labelGroup', async (id, { projects: reached }) => {
  const [one] = await db
    .select()
    .from(labelGroup)
    .where(and(eq(labelGroup.id, id), inArray(labelGroup.projectId, reached)));
  if (!one) return undefined;
  const { name, color } = one;
  const inside = await db.$count(label, eq(label.groupId, id));
  return {
    card: { id, name, color, contents: content('labels', inside, true) },
    values: { name, color },
  };
});

const types = source<number>('type', async (id, { projects: reached }) => {
  const [one] = await db
    .select()
    .from(issueType)
    .where(and(eq(issueType.id, id), inArray(issueType.projectId, reached)));
  if (!one) return undefined;
  const { name, icon, color, isDefault } = one;
  const items = await db.$count(issue, and(eq(issue.typeId, id), isNull(issue.deletedAt)));
  return {
    card: { id, name, color, contents: content('items', items, true) },
    values: { name, icon, color, isDefault },
  };
});

const fields = source<number>('field', async (id, { projects: reached }) => {
  const [one] = await db
    .select()
    .from(customField)
    .where(and(eq(customField.id, id), inArray(customField.projectId, reached)));
  if (!one) return undefined;
  const { name, issueTypeId, showInBody, memberScope } = one;
  const [filled] = await db
    .select({ count: sql<number>`count(distinct ${issueFieldValue.issueId})::int` })
    .from(issueFieldValue)
    .where(eq(issueFieldValue.fieldId, id));
  return {
    card: { id, name, contents: content('values', filled.count) },
    values: { name, issueTypeId, showInBody, memberScope },
  };
});

const issueTemplates = source<number>('template', async (id, { projects: reached }) => {
  const [one] = await db
    .select()
    .from(issueTemplate)
    .where(and(eq(issueTemplate.id, id), inArray(issueTemplate.projectId, reached)));
  if (!one) return undefined;
  const { name, description, titleTemplate, descriptionTemplate } = one;
  const { typeId, columnId, priority, assigneeUserId } = one;
  return {
    card: { id, name, text: start(description) },
    values: {
      name,
      description,
      titleTemplate,
      descriptionTemplate,
      typeId,
      columnId,
      priority,
      assigneeUserId,
    },
  };
});

const views = source<number>('view', async (id, { userId, projects: reached }) => {
  const [row] = await db
    .select({ view: projectView, person: personFields })
    .from(projectView)
    .leftJoin(user, eq(user.id, projectView.ownerUserId))
    .where(
      and(
        eq(projectView.id, id),
        inArray(projectView.projectId, reached),
        or(eq(projectView.isPrivate, false), eq(projectView.ownerUserId, userId)),
      ),
    );
  if (!row) return undefined;
  const { name, icon, filters, display } = row.view;
  return { card: { id, name, person: row.person }, values: { name, icon, filters, display } };
});

const dashboards = source<number>('dashboard', async (id, { projects: reached }) => {
  const [one] = await db
    .select()
    .from(projectDashboard)
    .where(and(eq(projectDashboard.id, id), inArray(projectDashboard.projectId, reached)));
  if (!one) return undefined;
  const { name, icon, layout } = one;
  const charts = Array.isArray(layout) ? layout.length : 0;
  return {
    card: { id, name, contents: content('charts', charts) },
    values: { name, icon, layout },
  };
});

const actions = source<number>('action', async (id, { projects: reached }) => {
  const [one] = await db
    .select()
    .from(projectAction)
    .where(and(eq(projectAction.id, id), inArray(projectAction.projectId, reached)));
  if (!one) return undefined;
  const { name, icon, condition, effect } = one;
  return { card: { id, name }, values: { name, icon, condition, effect } };
});

const webhooks = source<number>('webhook', async (id, { projects: reached }) => {
  const [one] = await db
    .select({ url: webhook.url, events: webhook.events, isActive: webhook.isActive })
    .from(webhook)
    .where(and(eq(webhook.id, id), inArray(webhook.projectId, reached)));
  return one && { card: { id, name: one.url }, values: one };
});

const schedules = source<number>('schedule', async (id, { projects: reached }) => {
  const [row] = await db
    .select({ schedule: agentSchedule, person: personFields })
    .from(agentSchedule)
    .innerJoin(aiAgent, eq(aiAgent.id, agentSchedule.agentId))
    .innerJoin(user, eq(user.id, aiAgent.userId))
    .where(and(eq(agentSchedule.id, id), inArray(agentSchedule.projectId, reached)));
  if (!row) return undefined;
  const { name, prompt, cron, timezone, status, columnId, agentId, delaySec } = row.schedule;
  return {
    card: { id, name, person: row.person, text: start(prompt) },
    values: { name, prompt, cron, timezone, status, columnId, agentId, delaySec },
  };
});

const agents = source<number>('agent', async (id, { userId, teamId }) => {
  // The rules of the agent routes, which check them in their handlers.
  const visible = await getAgentById(id, teamId, userId);
  if (!visible) throw new HttpError(404, 'Agent not found');
  const [{ canManage }] = await agentsForCaller({ teamId, userId, role: 'member' }, [visible]);
  const { name, image, username, model, instructions, maxSteps } = visible;
  const { triggerOnMention, triggerOnAssign, chatEnabled } = visible;
  const own = await db.$count(agentSchedule, eq(agentSchedule.agentId, id));
  return {
    card: {
      id,
      name,
      person: { id: visible.userId, name, image },
      place: `@${username}`,
      contents: content('schedules', own),
    },
    values: canManage
      ? {
          name,
          username,
          model,
          instructions,
          maxSteps,
          triggerOnMention,
          triggerOnAssign,
          chatEnabled,
        }
      : undefined,
  };
});

const skills = source<number>('skill', async (id, { teamId }) => {
  const [one] = await db
    .select()
    .from(agentSkill)
    .where(and(eq(agentSkill.id, id), eq(agentSkill.teamId, teamId)));
  if (!one) return undefined;
  const { name, description } = one;
  const users = await db.$count(agentSkillLink, eq(agentSkillLink.skillId, id));
  return {
    card: { id, name, text: start(description), contents: content('agents', users, true) },
    values: { name, description },
  };
});

const roles = source<number>('role', async (id, { teamId }) => {
  const [one] = await db
    .select()
    .from(teamRole)
    .where(and(eq(teamRole.id, id), eq(teamRole.teamId, teamId)));
  if (!one) return undefined;
  const { name, permissions } = one;
  const members = await db.$count(projectMember, eq(projectMember.roleId, id));
  return {
    card: { id, name, contents: content('members', members, true) },
    values: { name, permissions },
  };
});

const members = source<string>('member', async (id, { projectId }) => {
  if (projectId == null) return undefined;
  const [row] = await db
    .select({ person: personFields, member: projectMember, role: teamRole.name })
    .from(projectMember)
    .innerJoin(user, eq(user.id, projectMember.userId))
    .leftJoin(teamRole, eq(teamRole.id, projectMember.roleId))
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, id)));
  if (!row) return undefined;
  const { role, roleId, description } = row.member;
  return {
    card: {
      id,
      name: row.person.name,
      person: row.person,
      place: row.role ?? undefined,
      isOwner: role === 'owner',
    },
    values: { role, roleId, description },
  };
});

const invites = source<number>('invite', async (id, { projectId }) => {
  if (!Number.isInteger(id) || projectId == null) return undefined;
  const [row] = await db
    .select({ email: teamInvite.email, projectRole: teamInvite.projectRole, role: teamRole.name })
    .from(teamInvite)
    .leftJoin(teamRole, eq(teamRole.id, teamInvite.roleId))
    .where(and(eq(teamInvite.id, id), eq(teamInvite.projectId, projectId)));
  if (!row) return undefined;
  const { email, role, projectRole } = row;
  return { card: { id, name: email, place: role ?? undefined, isOwner: projectRole === 'owner' } };
});

const projectTemplates = source<number>('template', async (id, { teamId }) => {
  const [one] = await db
    .select({ name: projectTemplate.name, description: projectTemplate.description })
    .from(projectTemplate)
    .innerJoin(team, eq(team.workspaceId, projectTemplate.workspaceId))
    .where(and(eq(projectTemplate.id, id), eq(team.id, teamId)));
  return one && { card: { id, name: one.name, text: start(one.description) }, values: one };
});

function parseTrashInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= PG_INT_MAX ? parsed : null;
}

const trashItems = source<string>('trash', async (id, { projects: reached, projectId }, args) => {
  if (projectId == null || !reached.includes(projectId)) return undefined;
  const kind = args.kind;
  if (kind === 'issue') {
    const issueId = parseTrashInt(id);
    if (issueId === null) return undefined;
    const [row] = await db
      .select({
        issue,
        key: project.key,
        state: stateFields,
        person: personFields,
      })
      .from(issue)
      .innerJoin(project, eq(project.id, issue.projectId))
      .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
      .leftJoin(user, eq(user.id, issue.assigneeUserId))
      .where(
        and(eq(issue.id, issueId), eq(issue.projectId, projectId), isNotNull(issue.deletedAt)),
      );
    if (!row) return undefined;
    const [subtasks, commentCount, files] = await Promise.all([
      db.$count(issue, and(eq(issue.deletedByParentId, issueId), isNotNull(issue.deletedAt))),
      db.$count(
        issueActivity,
        and(
          eq(issueActivity.issueId, issueId),
          eq(issueActivity.kind, 'comment'),
          eq(issueActivity.deletedWith, 'issue'),
          isNotNull(issueActivity.deletedAt),
        ),
      ),
      db.$count(
        issueAttachment,
        and(
          eq(issueAttachment.issueId, issueId),
          eq(issueAttachment.deletedWithParent, true),
          isNotNull(issueAttachment.deletedAt),
        ),
      ),
    ]);
    return {
      kind: 'issue',
      card: {
        id,
        key: `${row.key}-${row.issue.sequenceNumber}`,
        name: row.issue.title,
        state: row.state,
        person: row.person,
        priority: row.issue.priority,
        contents: [
          ...content('subtasks', subtasks),
          ...content('comments', commentCount),
          ...content('files', files),
        ],
      },
    };
  }
  if (kind === 'comment') {
    const commentId = parseTrashInt(id);
    if (commentId === null) return undefined;
    const [row] = await db
      .select({ body: issueActivity.body, issue: issueName, person: personFields })
      .from(issueActivity)
      .innerJoin(issue, eq(issue.id, issueActivity.issueId))
      .innerJoin(project, eq(project.id, issue.projectId))
      .leftJoin(user, eq(user.id, issueActivity.actorUserId))
      .where(
        and(
          eq(issueActivity.id, commentId),
          eq(issueActivity.kind, 'comment'),
          eq(issue.projectId, projectId),
          isNotNull(issueActivity.deletedAt),
        ),
      );
    if (!row) return undefined;
    const replies = await db.$count(
      issueActivity,
      and(
        eq(issueActivity.replyToId, commentId),
        eq(issueActivity.deletedWith, 'comment'),
        isNotNull(issueActivity.deletedAt),
      ),
    );
    return {
      kind: 'comment',
      card: {
        id,
        name: row.person?.name ?? '',
        person: row.person,
        text: start(row.body),
        place: row.issue,
        contents: content('replies', replies),
      },
    };
  }
  if (kind === 'attachment') {
    const [row] = await db
      .select({
        name: issueAttachment.filename,
        bytes: issueAttachment.sizeBytes,
        place: issueName,
      })
      .from(issueAttachment)
      .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
      .innerJoin(project, eq(project.id, issue.projectId))
      .where(
        and(
          sql`${issueAttachment.publicId}::text = ${id}`,
          eq(issue.projectId, projectId),
          isNotNull(issueAttachment.deletedAt),
        ),
      );
    return row && { kind: 'file', card: { id, ...row } };
  }
  return undefined;
});

export const SUBJECT_SOURCES: Record<string, SubjectSource> = {
  issues,
  documents,
  'documents/comments': documentComments,
  'documents/assets': documentAssets,
  'note-boards': noteBoards,
  initiatives,
  'initiative-comments': comments,
  cycles,
  projects,
  comments,
  attachments,
  checklists,
  'checklists/items': checklistItems,
  worklogs,
  columns,
  labels,
  'label-groups': labelGroups,
  'issue-types': types,
  'custom-fields': fields,
  'issue-templates': issueTemplates,
  views,
  dashboards,
  actions,
  webhooks,
  'agent-schedules': schedules,
  'ai-agents': agents,
  'agent-skills': skills,
  roles,
  members,
  invites,
  'project-templates': projectTemplates,
  trash: trashItems,
};
