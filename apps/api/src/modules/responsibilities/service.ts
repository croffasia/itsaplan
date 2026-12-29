import {
  aiAgent,
  customField,
  db,
  initiative,
  issue,
  issueFieldMember,
  issueFieldValue,
  project,
  projectColumn,
  projectMember,
  projectResponsibility,
  team,
  user,
} from '@repo/db';
import { and, eq, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { projectAccesses } from '#shared/access';
import { groupBy, HttpError } from '#shared/lib';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { hasPermission } from '#shared/permissions';
import { initiativeReach } from '#modules/initiatives/access';
import { projectRefSql } from '#modules/teams/ref';
import type { Config, MatrixProject } from './model';

const roles = ['responsible', 'owner', 'consulted', 'informed'] as const;
const defaults: Config = {
  enabled: false,
  framework: 'RACI',
  responsible: null,
  owner: null,
  consulted: null,
  informed: null,
};

function memberFields(projectIds: number[]) {
  return and(
    inArray(customField.projectId, projectIds),
    isNull(customField.issueTypeId),
    inArray(customField.fieldType, ['member', 'multi_member']),
  );
}

// A field can change type after it was mapped.
function mappedField(
  role: (typeof roles)[number],
  id: number | null,
  fields: { id: number; fieldType: string }[],
) {
  return fields.some(
    (field) => field.id === id && (role !== 'owner' || field.fieldType === 'member'),
  )
    ? id
    : null;
}

export async function saveConfig(projectId: number, config: Config, previous?: Config) {
  const ids = roles.map((role) => config[role]).filter((id) => id != null);
  if (config.enabled && ids.length === 0) throw new HttpError(400, 'Map at least one role');
  if (new Set(ids).size !== ids.length)
    throw new HttpError(400, 'Use a different field for each role');

  await db.transaction(async (tx) => {
    // The first save has no mapping row to lock.
    await tx
      .select({ id: project.id })
      .from(project)
      .where(eq(project.id, projectId))
      .for('no key update');
    const [current = defaults] = await tx
      .select()
      .from(projectResponsibility)
      .where(eq(projectResponsibility.projectId, projectId));
    const check = [...ids, ...roles.map((role) => current[role]).filter((id) => id != null)];
    const fields = await tx
      .select({ id: customField.id, fieldType: customField.fieldType })
      .from(customField)
      .where(and(memberFields([projectId]), inArray(customField.id, check)))
      .for('share');
    if (
      previous &&
      (previous.enabled !== current.enabled ||
        previous.framework !== current.framework ||
        roles.some((role) => previous[role] !== mappedField(role, current[role], fields)))
    )
      throw new HttpError(409, 'The role mapping changed. Reopen the matrix.');
    if (ids.some((id) => !fields.some((field) => field.id === id)))
      throw new HttpError(400, 'Choose member fields shared by every issue in this project');
    if (mappedField('owner', config.owner, fields) !== config.owner)
      throw new HttpError(400, 'The owner field must hold one person');
    await tx
      .insert(projectResponsibility)
      .values({ ...config, projectId })
      .onConflictDoUpdate({
        target: projectResponsibility.projectId,
        set: { ...config, projectId },
      });
  });
  return config;
}

async function matrixProjects(
  workspaceId: number,
  userId: string,
  headers: Headers,
  projectId?: number,
): Promise<MatrixProject[]> {
  const accesses = await projectAccesses(userId, {
    workspaceId,
    mcpOnly: isMcpRequest(headers),
    projectIds: boundProjectIds(headers) ?? undefined,
  });
  const ids = [...accesses]
    .filter(
      ([id, access]) =>
        (projectId === undefined || projectId === id) &&
        hasPermission(access.permissions, 'work_items', 'read'),
    )
    .map(([id]) => id);
  if (!ids.length) return [];

  const rows = await db
    .select({
      id: project.id,
      ref: projectRefSql,
      name: project.name,
      config: projectResponsibility,
    })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .leftJoin(projectResponsibility, eq(projectResponsibility.projectId, project.id))
    .where(
      and(inArray(project.id, ids), isNull(project.archivedAt), eq(team.workspaceId, workspaceId)),
    )
    .orderBy(project.name, project.id);
  const projects: MatrixProject[] = [];
  for (const row of rows) {
    const { permissions } = accesses.get(row.id)!;
    const canConfigure = hasPermission(permissions, 'custom_fields', 'edit');
    if (!row.config?.enabled && !canConfigure) continue;
    const { enabled, framework, responsible, owner, consulted, informed } = row.config ?? defaults;
    projects.push({
      id: row.id,
      ref: row.ref,
      name: row.name,
      canConfigure,
      canEdit: hasPermission(permissions, 'work_items', 'edit'),
      canReadInitiatives: false,
      config: {
        enabled,
        framework: framework as Config['framework'],
        responsible,
        owner,
        consulted,
        informed,
      },
      fields: [],
      members: [],
      issues: [],
    });
  }
  return projects;
}

async function loadOptions(projects: Map<number, MatrixProject>, enabled: number[]) {
  const [fields, members] = await Promise.all([
    db
      .select({
        projectId: customField.projectId,
        id: customField.id,
        name: customField.name,
        fieldType: customField.fieldType,
        memberScope: customField.memberScope,
      })
      .from(customField)
      .where(memberFields([...projects.keys()]))
      .orderBy(customField.position, customField.id),
    db
      .select({
        projectId: projectMember.projectId,
        id: user.id,
        name: user.name,
        isAgent: sql<boolean>`${aiAgent.id} is not null`,
      })
      .from(projectMember)
      .innerJoin(user, eq(user.id, projectMember.userId))
      .leftJoin(aiAgent, eq(aiAgent.userId, user.id))
      .where(and(inArray(projectMember.projectId, enabled), sql`${user.active} is not false`))
      .orderBy(user.name, user.id),
  ]);
  for (const { projectId, ...field } of fields) {
    const target = projects.get(projectId)!;
    if (
      target.canConfigure ||
      roles.some((role) => mappedField(role, target.config[role], [field]) !== null)
    ) {
      target.fields.push(field as MatrixProject['fields'][number]);
    }
  }
  for (const target of projects.values()) {
    for (const role of roles) {
      target.config[role] = mappedField(role, target.config[role], target.fields);
    }
  }
  for (const { projectId, ...member } of members) projects.get(projectId)!.members.push(member);
}

async function issueAssignments(ids: number[]) {
  const [single, multiple] = await Promise.all([
    db
      .select({
        issueId: issueFieldValue.issueId,
        fieldId: issueFieldValue.fieldId,
        userId: issueFieldValue.valueUserId,
      })
      .from(issueFieldValue)
      .where(and(inArray(issueFieldValue.issueId, ids), isNotNull(issueFieldValue.valueUserId))),
    db
      .select({
        issueId: issueFieldMember.issueId,
        fieldId: issueFieldMember.fieldId,
        userId: issueFieldMember.userId,
      })
      .from(issueFieldMember)
      .where(inArray(issueFieldMember.issueId, ids))
      .orderBy(issueFieldMember.userId),
  ]);
  return groupBy([...single, ...multiple], (row) => row.issueId);
}

export async function readMatrix(
  workspaceId: number,
  userId: string,
  headers: Headers,
  { projectId, after, limit = 500 }: { projectId?: number; after?: number; limit?: number },
) {
  const projects = await matrixProjects(workspaceId, userId, headers, projectId);
  if (!projects.length) return { projects, nextCursor: null };
  const byId = new Map(projects.map((p) => [p.id, p]));
  const enabled = projects.filter((p) => p.config.enabled).map((p) => p.id);
  await loadOptions(byId, enabled);
  if (!enabled.length) return { projects, nextCursor: null };

  // An initiative is visible through its issue only where the viewer reads initiatives.
  const reach = await initiativeReach(workspaceId, userId, 'read', headers);
  const visible = new Set(reach.projects);
  for (const p of projects) p.canReadInitiatives = p.config.enabled && visible.has(p.id);
  const rows = await db
    .select({
      id: issue.id,
      projectId: issue.projectId,
      sequenceNumber: issue.sequenceNumber,
      identifier: sql<string>`${project.key} || '-' || ${issue.sequenceNumber}`,
      title: issue.title,
      status: projectColumn.name,
      parentId: issue.parentId,
      initiative: { id: initiative.id, title: initiative.title },
    })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(
      initiative,
      and(
        eq(initiative.id, issue.initiativeId),
        eq(initiative.workspaceId, workspaceId),
        inArray(issue.projectId, reach.projects),
      ),
    )
    .where(
      and(
        inArray(issue.projectId, enabled),
        isNull(issue.archivedAt),
        after === undefined ? undefined : gt(issue.id, after),
      ),
    )
    .orderBy(issue.id)
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const values = await issueAssignments(page.map((row) => row.id));
  const members = new Map(
    projects.map((p) => [p.id, new Set(p.members.map((member) => member.id))]),
  );
  for (const { projectId, ...row } of page) {
    const target = byId.get(projectId)!;
    const issueRow: MatrixProject['issues'][number] = {
      ...row,
      unavailable: [],
      responsible: [],
      owner: [],
      consulted: [],
      informed: [],
    };
    for (const { fieldId, userId } of values.get(row.id) ?? []) {
      const role = roles.find((key) => target.config[key] === fieldId);
      if (!role || !userId) continue;
      if (members.get(projectId)!.has(userId)) issueRow[role].push(userId);
      else if (!issueRow.unavailable.includes(role)) issueRow.unavailable.push(role);
    }
    target.issues.push(issueRow);
  }
  return { projects, nextCursor: rows.length > limit ? page[limit - 1]!.id : null };
}
