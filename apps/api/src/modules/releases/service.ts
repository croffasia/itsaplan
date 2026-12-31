import {
  cycle,
  db,
  issue,
  project,
  projectColumn,
  releaseChange,
  releaseIssue,
  releaseStep,
  revision,
  team,
  teamMember,
  teamRelease,
  user,
  type DbExecutor,
  type ReleaseStage,
} from '@repo/db';
import { and, desc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { projectAccesses, type TeamMembership } from '#shared/access';
import { HttpError, iso, likePattern } from '#shared/lib';
import { getTeamLimits } from '#shared/limits';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { hasPermission } from '#shared/permissions';
import { projectRefSql } from '#modules/teams/ref';
import { runsTeam } from '#modules/teams/service';
import {
  stages,
  type candidateQuery,
  type changeReleaseBody,
  type createReleaseBody,
} from './model';

type Change = typeof changeReleaseBody.static;

const summary = {
  id: teamRelease.id,
  name: teamRelease.name,
  targetDate: teamRelease.targetDate,
  leadUserId: teamRelease.leadUserId,
  stage: teamRelease.stage,
  version: teamRelease.version,
};

function inTeam(teamId: number, id: number) {
  return and(eq(teamRelease.teamId, teamId), eq(teamRelease.id, id));
}

function requireHuman(member: TeamMembership) {
  if (member.role === 'agent') throw new HttpError(403, 'Only people can read releases');
}

function people(teamId: number, tx: DbExecutor, userId?: string) {
  return tx
    .select({ id: user.id, name: user.name })
    .from(teamMember)
    .innerJoin(user, eq(teamMember.userId, user.id))
    .where(
      and(
        eq(teamMember.teamId, teamId),
        ne(teamMember.role, 'agent'),
        eq(user.active, true),
        userId === undefined ? undefined : eq(user.id, userId),
      ),
    )
    .orderBy(user.name, user.id);
}

async function requirePerson(tx: DbExecutor, teamId: number, id?: string | null) {
  if (id != null && !(await people(teamId, tx, id).for('share')).length) {
    throw new HttpError(400, 'Choose a person on this team');
  }
}

export async function listReleases(member: TeamMembership, teamRequest: boolean) {
  requireHuman(member);
  const [releases, members] = await Promise.all([
    db
      .select(summary)
      .from(teamRelease)
      .where(eq(teamRelease.teamId, member.teamId))
      .orderBy(desc(teamRelease.id)),
    people(member.teamId, db),
  ]);
  return { canManage: teamRequest && runsTeam(member.role), releases, members };
}

// Recheck the current project of the issue for both the scope and its history. An issue
// may have moved since the release was planned.
async function visibleProjects(member: TeamMembership, headers: Headers) {
  const bound = boundProjectIds(headers);
  const projects = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.teamId, member.teamId));
  const [access, limits] = await Promise.all([
    projectAccesses(member.userId, {
      projectIds: projects.map((p) => p.id).filter((id) => !bound || bound.includes(id)),
      mcpOnly: isMcpRequest(headers),
    }),
    getTeamLimits(member.teamId),
  ]);
  const issues: number[] = [];
  const cycles: number[] = [];
  for (const [id, grant] of access) {
    if (!hasPermission(grant.permissions, 'work_items', 'read')) continue;
    issues.push(id);
    if (
      !limits.blockedFeatures.includes('cycles') &&
      hasPermission(grant.permissions, 'cycles', 'read')
    ) {
      cycles.push(id);
    }
  }
  return {
    visible: and(
      eq(project.teamId, member.teamId),
      isNull(project.archivedAt),
      inArray(project.id, issues),
    ),
    cycles,
  };
}

const identifier = sql<string>`${project.key} || '-' || ${issue.sequenceNumber}`;

function issuesIn(
  tx: DbExecutor,
  scope: Awaited<ReturnType<typeof visibleProjects>>,
  options: { releaseId: number } | { query: string; releaseId?: number },
) {
  const search = 'query' in options;
  const term = search ? options.query : '';
  const pattern = term ? likePattern(term) : null;
  const link =
    options.releaseId === undefined ? sql`false` : eq(releaseIssue.releaseId, options.releaseId);
  const rows = tx
    .select({
      id: issue.id,
      identifier,
      title: issue.title,
      projectId: project.id,
      projectName: project.name,
      projectRef: projectRefSql,
      status: projectColumn.name,
      done: sql<boolean>`${projectColumn.stateType} = 'completed'`,
      canceled: sql<boolean>`${projectColumn.stateType} = 'canceled'`,
      cycleId: cycle.id,
      cycleName: cycle.name,
      components: sql<string[]>`coalesce(${releaseIssue.components}, '{}'::text[])`.mapWith(
        releaseIssue.components,
      ),
    })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(releaseIssue, and(link, eq(releaseIssue.issueId, issue.id)))
    .leftJoin(
      cycle,
      and(
        eq(cycle.id, issue.cycleId),
        eq(project.cyclesEnabled, true),
        inArray(project.id, scope.cycles),
        or(eq(cycle.projectId, project.id), eq(cycle.teamId, team.id)),
      ),
    )
    .where(
      and(
        scope.visible,
        search ? isNull(releaseIssue.issueId) : link,
        pattern ? or(ilike(issue.title, pattern), ilike(identifier, pattern)) : undefined,
      ),
    )
    .orderBy(...(term ? [desc(eq(identifier, term.toUpperCase()))] : []), desc(issue.id));
  return search ? rows.limit(50) : rows;
}

async function readRelease(tx: DbExecutor, teamId: number, releaseId: number) {
  const [release] = await tx.select(summary).from(teamRelease).where(inTeam(teamId, releaseId));
  if (!release) throw new HttpError(404, 'Release not found');
  return release;
}

export async function searchCandidates(
  member: TeamMembership,
  headers: Headers,
  { q, releaseId }: typeof candidateQuery.static,
) {
  if (releaseId !== undefined) await readRelease(db, member.teamId, releaseId);
  return issuesIn(db, await visibleProjects(member, headers), {
    query: q?.trim() ?? '',
    releaseId,
  });
}

export async function getRelease(member: TeamMembership, releaseId: number, headers: Headers) {
  requireHuman(member);
  const scope = await visibleProjects(member, headers);
  return db.transaction(
    async (tx) => {
      const release = await readRelease(tx, member.teamId, releaseId);
      const issues = await issuesIn(tx, scope, { releaseId });
      const steps = await tx
        .select({
          id: releaseStep.id,
          title: releaseStep.title,
          ownerUserId: releaseStep.ownerUserId,
          dueDate: releaseStep.dueDate,
          requiredBefore: releaseStep.requiredBefore,
          done: releaseStep.done,
        })
        .from(releaseStep)
        .where(eq(releaseStep.releaseId, releaseId))
        .orderBy(releaseStep.id);
      const changes = await tx
        .select({
          issueId: issue.id,
          projectId: project.id,
          identifier,
          action: releaseChange.action,
          reason: releaseChange.reason,
          createdAt: releaseChange.createdAt,
        })
        .from(releaseChange)
        .innerJoin(issue, eq(issue.id, releaseChange.issueId))
        .innerJoin(project, eq(project.id, issue.projectId))
        .where(and(eq(releaseChange.releaseId, releaseId), scope.visible))
        .orderBy(desc(releaseChange.id));
      // A removed issue can still move out of view while its change history is open.
      const projects = new Set(issues.map((i) => i.projectId));
      for (const change of changes) projects.add(change.projectId);
      const scopes = Array.from(projects, (id) => `board:${id}`);
      const markers = scopes.length
        ? await tx
            .select({ scope: revision.scope, rev: revision.rev })
            .from(revision)
            .where(inArray(revision.scope, scopes))
        : [];
      const boardRevs = Object.fromEntries(scopes.map((scope) => [scope, '0']));
      for (const marker of markers) boardRevs[marker.scope] = String(marker.rev);
      return {
        ...release,
        boardRevs,
        issues,
        steps,
        changes: changes.map(({ projectId: _, ...c }) => ({ ...c, createdAt: iso(c.createdAt) })),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

function nonBlank(value: string) {
  if (!value.trim()) throw new HttpError(400, 'Enter a non-empty value');
  return value.trim();
}

export function createRelease(teamId: number, body: typeof createReleaseBody.static) {
  return db.transaction(async (tx) => {
    // Lock the template before the insert takes the team's revision lock, in the same
    // order as an edit to the template.
    if (body.templateId !== undefined) {
      const [source] = await tx
        .select({ id: teamRelease.id })
        .from(teamRelease)
        .where(inTeam(teamId, body.templateId))
        .for('share');
      if (!source) throw new HttpError(404, 'Checklist template not found');
    }
    await requirePerson(tx, teamId, body.leadUserId);
    const [release] = await tx
      .insert(teamRelease)
      .values({
        teamId,
        name: nonBlank(body.name),
        targetDate: body.targetDate,
        leadUserId: body.leadUserId,
      })
      .returning(summary);
    if (body.templateId !== undefined) {
      await tx.execute(sql`
        INSERT INTO release_step (release_id, title, required_before, owner_user_id)
        SELECT ${release.id}, s.title, s.required_before, u.id
        FROM release_step s
        LEFT JOIN team_member m ON m.user_id = s.owner_user_id
          AND m.team_id = ${teamId} AND m.role <> 'agent'
        LEFT JOIN "user" u ON u.id = m.user_id AND u.active
        WHERE s.release_id = ${body.templateId}
        ORDER BY s.id
      `);
    }
    return release;
  });
}

type Current = { id: number; stage: ReleaseStage };

async function changeScope(
  tx: DbExecutor,
  member: TeamMembership,
  current: Current,
  change: Extract<Change, { action: 'add' | 'remove' }>,
) {
  const { issueId, action } = change;
  const releaseId = current.id;
  const reason = change.reason?.trim() ?? '';
  if (current.stage !== 'planning' && !reason)
    throw new HttpError(400, 'Give a reason for changing the scope');
  // Only a manager or owner can change a release. Both read every project on their team.
  const [task] = await tx
    .select({ id: issue.id })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(
      and(eq(issue.id, issueId), eq(project.teamId, member.teamId), isNull(project.archivedAt)),
    )
    .for('share');
  if (!task) throw new HttpError(404, 'Issue not found');
  if (action === 'add') {
    const components = [...new Set(change.components.map(nonBlank))];
    const [added] = await tx
      .insert(releaseIssue)
      .values({ releaseId, issueId, components })
      .onConflictDoNothing()
      .returning({ id: releaseIssue.issueId });
    if (!added) throw new HttpError(409, 'This release already includes the issue');
  } else {
    const [removed] = await tx
      .delete(releaseIssue)
      .where(and(eq(releaseIssue.releaseId, releaseId), eq(releaseIssue.issueId, issueId)))
      .returning({ id: releaseIssue.issueId });
    if (!removed) throw new HttpError(404, 'Issue not found in release');
  }
  await tx
    .insert(releaseChange)
    .values({ releaseId, issueId, action, reason, actorUserId: member.userId });
}

function passed(stage: ReleaseStage, requiredBefore: ReleaseStage | null) {
  return requiredBefore != null && stages.indexOf(requiredBefore) <= stages.indexOf(stage);
}

async function changeChecklist(
  tx: DbExecutor,
  teamId: number,
  current: Current,
  change: Extract<Change, { action: 'check' | 'deleteStep' | 'step' }>,
) {
  if (change.action === 'step') {
    if (passed(current.stage, change.requiredBefore))
      throw new HttpError(409, 'Choose a future stage');
    await requirePerson(tx, teamId, change.ownerUserId);
    await tx.insert(releaseStep).values({
      releaseId: current.id,
      title: nonBlank(change.title),
      ownerUserId: change.ownerUserId,
      dueDate: change.dueDate,
      requiredBefore: change.requiredBefore,
    });
    return;
  }
  const where = and(eq(releaseStep.id, change.stepId), eq(releaseStep.releaseId, current.id));
  const [step] = await tx
    .select({ requiredBefore: releaseStep.requiredBefore })
    .from(releaseStep)
    .where(where);
  if (!step) throw new HttpError(404, 'Checklist step not found');
  if (
    passed(current.stage, step.requiredBefore) &&
    (change.action === 'deleteStep' || !change.done)
  ) {
    throw new HttpError(409, 'A past stage requires this step');
  }
  if (change.action === 'deleteStep') await tx.delete(releaseStep).where(where);
  else await tx.update(releaseStep).set({ done: change.done }).where(where);
}

export function changeRelease(member: TeamMembership, releaseId: number, change: Change) {
  return db.transaction(async (tx) => {
    const where = inTeam(member.teamId, releaseId);
    const [current] = await tx.select(summary).from(teamRelease).where(where).for('update');
    if (!current) throw new HttpError(404, 'Release not found');
    if (change.version !== current.version)
      throw new HttpError(409, 'This release has changed. Refresh it and try again.');
    if (current.stage === 'released') throw new HttpError(409, 'This release has shipped');
    const update: Partial<typeof teamRelease.$inferInsert> = { version: current.version + 1 };
    switch (change.action) {
      case 'edit':
        await requirePerson(tx, member.teamId, change.leadUserId);
        update.name = nonBlank(change.name);
        update.targetDate = change.targetDate;
        update.leadUserId = change.leadUserId;
        break;
      case 'stage': {
        const next = stages.indexOf(current.stage) + 1;
        if (stages[next] !== change.stage) throw new HttpError(409, 'Choose the next stage');
        const [blocked] = await tx
          .select({ id: releaseStep.id })
          .from(releaseStep)
          .where(
            and(
              eq(releaseStep.releaseId, releaseId),
              eq(releaseStep.done, false),
              inArray(releaseStep.requiredBefore, stages.slice(0, next + 1)),
            ),
          )
          .limit(1);
        if (blocked) throw new HttpError(409, 'Complete the required checklist steps first');
        update.stage = change.stage;
        break;
      }
      case 'add':
      case 'remove':
        await changeScope(tx, member, current, change);
        break;
      case 'step':
      case 'check':
      case 'deleteStep':
        await changeChecklist(tx, member.teamId, current, change);
        break;
    }
    const [updated] = await tx.update(teamRelease).set(update).where(where).returning(summary);
    return updated;
  });
}
