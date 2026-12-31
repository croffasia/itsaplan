import {
  aiAgent,
  customField,
  cycle,
  db,
  initiative,
  issue,
  issueActivity,
  issueType,
  label,
  project,
  projectColumn,
  projectDocument,
  team,
  teamRole,
  user,
} from '@repo/db';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { projectAccesses } from '#shared/access';
import { PG_INT_MAX } from '#shared/lib';
import { documentVisibleTo } from '#modules/documents/access';
import { holdingIssuesOf } from '#modules/initiatives/access';
import type { Caller } from './subjects';

// The names of what a call's arguments point at by id, so a person reads "MKT-12 Fix login"
// where the agent sent `issueId: 42`. The agent chooses the ids and reads the names back, so only
// what the agent itself reaches is named.

type Named = { id: number | string; name: string };

interface Reach {
  userId: string;
  teamId: number;
  projects: number[];
}

type OwnedByProject = PgTable & { id: AnyPgColumn; projectId: AnyPgColumn; name: AnyPgColumn };

const inProject =
  (table: OwnedByProject) =>
  (ids: number[], { projects }: Reach): PromiseLike<Named[]> =>
    db
      .select({ id: sql<number>`${table.id}`, name: sql<string>`${table.name}` })
      .from(table)
      .where(and(inArray(table.id, ids), inArray(table.projectId, projects)));

export const issueName = sql<string>`${project.key} || '-' || ${issue.sequenceNumber} || ' ' || ${issue.title}`;

const byId = {
  type: inProject(issueType),
  field: inProject(customField),
  column: inProject(projectColumn),
  label: inProject(label),
  project: (ids, { projects }) =>
    db
      .select({ id: project.id, name: project.name })
      .from(project)
      .where(and(inArray(project.id, ids), inArray(project.id, projects))),
  issue: (ids, { projects }) =>
    db
      .select({ id: issue.id, name: issueName })
      .from(issue)
      .innerJoin(project, eq(project.id, issue.projectId))
      .where(
        and(inArray(issue.id, ids), inArray(issue.projectId, projects), isNull(issue.deletedAt)),
      ),
  comment: (ids, { projects }) =>
    db
      .select({ id: issueActivity.id, name: sql<string>`left(${issueActivity.body}, 200)` })
      .from(issueActivity)
      .innerJoin(issue, eq(issue.id, issueActivity.issueId))
      .where(
        and(
          inArray(issueActivity.id, ids),
          inArray(issue.projectId, projects),
          isNull(issue.deletedAt),
          isNull(issueActivity.deletedAt),
          eq(issueActivity.internal, false),
        ),
      ),
  document: (ids, { userId, teamId, projects }) =>
    db
      .select({ id: projectDocument.id, name: projectDocument.title })
      .from(projectDocument)
      .where(
        and(
          inArray(projectDocument.id, ids),
          or(inArray(projectDocument.projectId, projects), eq(projectDocument.teamId, teamId)),
          documentVisibleTo(userId),
        ),
      ),
  initiative: (ids, { teamId, projects }) =>
    db
      .select({ id: initiative.id, name: initiative.title })
      .from(initiative)
      .where(
        and(
          inArray(initiative.id, ids),
          or(eq(initiative.teamId, teamId), holdingIssuesOf(projects)),
        ),
      ),
  cycle: (ids, { teamId, projects }) =>
    db
      .select({ id: cycle.id, name: cycle.name })
      .from(cycle)
      .where(
        and(
          inArray(cycle.id, ids),
          or(inArray(cycle.projectId, projects), eq(cycle.teamId, teamId)),
        ),
      ),
  team: (ids, { teamId, projects }) =>
    db
      .select({ id: team.id, name: team.name })
      .from(team)
      .where(
        and(
          inArray(team.id, ids),
          or(
            eq(team.id, teamId),
            inArray(
              team.id,
              db.select({ id: project.teamId }).from(project).where(inArray(project.id, projects)),
            ),
          ),
        ),
      ),
  role: (ids, { teamId }) =>
    db
      .select({ id: teamRole.id, name: teamRole.name })
      .from(teamRole)
      .where(
        and(inArray(teamRole.id, ids), or(eq(teamRole.teamId, teamId), isNull(teamRole.teamId))),
      ),
  agent: (ids, { teamId }) =>
    db
      .select({ id: aiAgent.id, name: user.name })
      .from(aiAgent)
      .innerJoin(user, eq(user.id, aiAgent.userId))
      .where(and(inArray(aiAgent.id, ids), eq(aiAgent.teamId, teamId))),
} satisfies Record<string, (ids: number[], reach: Reach) => PromiseLike<Named[]>>;

const people = (ids: string[]) =>
  db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, ids));

// `issueId`, `issueIds`, `parentIssueId`: the kind is the word before Id. A parent is of the kind
// of what it is given to.
function kindOf(argument: string, subject: string): keyof typeof byId | undefined {
  if (argument === 'replyToId') return 'comment';
  if (/^(newP|p)arentId$/.test(argument)) return subject === 'document' ? 'document' : 'issue';
  const word = argument.match(/([A-Za-z][a-z]*)Ids?$/)?.[1]?.toLowerCase();
  return word && word in byId ? (word as keyof typeof byId) : undefined;
}

// Whether an argument can be the id of a row: a route may take any number.
export const isRowId = (id: unknown): id is number =>
  Number.isInteger(id) && Math.abs(id as number) <= PG_INT_MAX;

export async function reachedProjects({ userId, boundProjectIds }: Caller): Promise<number[]> {
  const projectIds = boundProjectIds ?? undefined;
  return [...(await projectAccesses(userId, { projectIds })).keys()];
}

export async function argumentNames(
  args: Record<string, unknown>,
  caller: Caller,
  subject = 'issue',
): Promise<Record<string, string>> {
  const reach = { ...caller, projects: await reachedProjects(caller) };
  const named = await Promise.all(
    Object.entries(args).map(async ([argument, value]) => {
      const values = [value].flat();
      let found: Named[] = [];
      const kind = kindOf(argument, subject);
      if (kind) {
        const ids = values.filter(isRowId);
        if (ids.length > 0) found = await byId[kind](ids, reach);
      } else if (/[uU]serIds?$/.test(argument)) {
        const ids = values.filter((id): id is string => typeof id === 'string' && id !== '');
        if (ids.length > 0) found = await people(ids);
      }
      const names = new Map(found.map(({ id, name }) => [id, name]));
      // One the agent does not reach stands by its id, so a list never looks shorter than it is.
      const told = values.map((id) => names.get(id as number | string) ?? String(id));
      return [argument, names.size > 0 ? told : []] as const;
    }),
  );
  return Object.fromEntries(
    named.flatMap(([argument, names]) =>
      names.length > 0 ? [[argument, names.join(', ')] as const] : [],
    ),
  );
}
