import { databaseKnowsTimezone, db, cycle, project, team, teamMember } from '@repo/db';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { isValidTimezone } from '#modules/user-preferences/service';
import { FINISHED } from './service';

// The time zone of a team: the days of its cycles, and of its projects' cycles, start and end
// at midnight there.

// Both sides count days: the api in the runtime, the lists and reports in the database.
async function isKnown(timezone: string): Promise<boolean> {
  if (!isValidTimezone(timezone)) return false;
  const [row] = await db
    .select({ known: databaseKnowsTimezone(timezone) })
    .from(sql`(select 1) as one`);
  return row!.known;
}

// Moves the cycles that have not finished to the new zone. The finished ones keep the zone
// they ended in, so their reports stay as they were. So does one made on its last day when
// that day is already over in the new zone: there it would read as made after its end and
// never roll over.
async function moveTeam(teamId: number, timezone: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(team).set({ timezone }).where(eq(team.id, teamId));
    const projects = tx.select({ id: project.id }).from(project).where(eq(project.teamId, teamId));
    await tx
      .update(cycle)
      .set({ timezone, updatedAt: sql`now()` })
      .where(
        and(
          or(eq(cycle.teamId, teamId), inArray(cycle.projectId, projects)),
          sql`not ${FINISHED}`,
          sql`${cycle.createdAt} < (${cycle.endDate} + 1)::timestamp at time zone ${timezone}`,
        ),
      );
  });
}

export async function setTeamTimezone(
  teamId: number,
  timezone: string,
): Promise<{ timezone: string }> {
  if (!(await isKnown(timezone))) throw new HttpError(400, 'Unknown timezone');
  await moveTeam(teamId, timezone);
  return { timezone };
}

// The first team of an account is made at sign-up, before the browser tells the account's
// zone. A team with no zone yet takes the one its owner saves.
export async function adoptOwnerTimezone(userId: string, timezone: string): Promise<void> {
  const teams = await db
    .select({ id: team.id })
    .from(team)
    .innerJoin(teamMember, eq(teamMember.teamId, team.id))
    .where(and(isNull(team.timezone), eq(teamMember.userId, userId), eq(teamMember.role, 'owner')));
  if (teams.length === 0 || !(await isKnown(timezone))) return;
  for (const { id } of teams) await moveTeam(id, timezone);
}
