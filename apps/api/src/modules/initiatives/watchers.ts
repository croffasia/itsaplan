import { aiAgent, db, initiativeWatcher, user, userPreference } from '@repo/db';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { seesInitiativeOf, type InitiativeOwner } from './access';

// Who follows the comments of an initiative, by the rules of issue watchers
// (issues/watchers.ts): writing a comment, being mentioned in one, or owning the initiative
// when a comment comes subscribes a person. Unsubscribing keeps the row with subscribed =
// false, and the rules insert and never update, so it sticks.

async function keepReaders(owner: InitiativeOwner, userIds: string[]): Promise<string[]> {
  const sees = await Promise.all(userIds.map((userId) => seesInitiativeOf(owner, userId)));
  return userIds.filter((_, index) => sees[index]);
}

// Subscribes the people among userIds who see the initiative, are not agents and keep
// auto-subscribe on.
export async function autoWatchInitiative(
  owner: InitiativeOwner,
  userIds: (string | null | undefined)[],
): Promise<void> {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return;
  const rows = await db
    .select({ userId: user.id })
    .from(user)
    .leftJoin(userPreference, eq(userPreference.userId, user.id))
    .leftJoin(aiAgent, eq(aiAgent.userId, user.id))
    .where(
      and(
        inArray(user.id, ids),
        isNull(aiAgent.id),
        or(isNull(userPreference.autoWatch), eq(userPreference.autoWatch, true)),
      ),
    );
  const eligible = await keepReaders(
    owner,
    rows.map((row) => row.userId),
  );
  if (eligible.length === 0) return;
  await db
    .insert(initiativeWatcher)
    .values(eligible.map((userId) => ({ initiativeId: owner.id, userId })))
    .onConflictDoNothing();
}

// The subscribed watchers who still see the initiative.
export async function initiativeWatcherIds(owner: InitiativeOwner): Promise<string[]> {
  const rows = await db
    .select({ userId: initiativeWatcher.userId })
    .from(initiativeWatcher)
    .where(
      and(eq(initiativeWatcher.initiativeId, owner.id), eq(initiativeWatcher.subscribed, true)),
    );
  return keepReaders(
    owner,
    rows.map((row) => row.userId),
  );
}

export async function setInitiativeWatching(
  initiativeId: number,
  userId: string,
  subscribed: boolean,
): Promise<void> {
  await db
    .insert(initiativeWatcher)
    .values({ initiativeId, userId, subscribed })
    .onConflictDoUpdate({
      target: [initiativeWatcher.initiativeId, initiativeWatcher.userId],
      set: { subscribed },
    });
}
