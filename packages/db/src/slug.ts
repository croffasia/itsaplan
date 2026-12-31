import { randomInt } from 'node:crypto';
import { and, eq, ne, sql, type SQL } from 'drizzle-orm';
import type { DbExecutor } from './client';
import { team, workspace } from './schema';

export const SLUG_PATTERN = '^[a-z][a-z0-9-]{0,38}[a-z0-9]$';

// A workspace is the first segment of the web app's paths (/acme/ops/MKT) and a team the first
// of the legacy paths it still redirects (/ops/MKT), so a slug must not be one of the app's
// own top-level segments.
const RESERVED_SLUGS = new Set([
  'account',
  'api',
  'discord',
  'docs',
  'forgot-password',
  'god',
  'home',
  'invite',
  'issue',
  'login',
  'media',
  'oauth',
  'project',
  'protected-media',
  'register',
  'reset-password',
  'settings',
  'share',
  'slack',
  'workspaces',
]);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

// Whether a team or a workspace other than `own` has the slug. Teams and workspaces share
// the slugs: the web app sends a legacy team path on to its workspace by the first segment
// alone.
export async function slugTaken(
  executor: DbExecutor,
  slug: string,
  own: { teamId?: number; workspaceId?: number } = {},
): Promise<boolean> {
  const teams = await executor.$count(
    team,
    and(eq(team.slug, slug), own.teamId == null ? undefined : ne(team.id, own.teamId)),
  );
  if (teams > 0) return true;
  const workspaces = await executor.$count(
    workspace,
    and(
      eq(workspace.slug, slug),
      own.workspaceId == null ? undefined : ne(workspace.id, own.workspaceId),
    ),
  );
  return workspaces > 0;
}

// Whether a team or a workspace had the slug before its last change, so the web app sends
// paths with it on to that one's current slug.
export async function slugRedirects(executor: DbExecutor, slug: string): Promise<boolean> {
  const teams = await executor.$count(team, eq(team.previousSlug, slug));
  return teams > 0 || (await executor.$count(workspace, eq(workspace.previousSlug, slug))) > 0;
}

const SLUG_LOCK_NAMESPACE = 1_145_390_937;

// No constraint spans team and workspace, so whoever writes a slug holds this lock until its
// transaction commits, and the check made under it sees every earlier writer.
async function lockSlug(executor: DbExecutor, slug: string): Promise<void> {
  await executor.execute(
    sql`select pg_advisory_xact_lock(${SLUG_LOCK_NAMESPACE}, hashtext(${slug}))`,
  );
}

// Whether `own` may take the slug: false when another team or workspace has it. Call it in
// the transaction that writes the slug; it also ends the redirect from the slug.
export async function claimSlug(
  executor: DbExecutor,
  slug: string,
  own: { teamId?: number; workspaceId?: number } = {},
): Promise<boolean> {
  await lockSlug(executor, slug);
  if (await slugTaken(executor, slug, own)) return false;
  await releaseSlug(executor, slug);
  return true;
}

// Ends the redirect from a slug that a team or a workspace is about to take. Call it in the
// transaction that writes the slug.
export async function releaseSlug(executor: DbExecutor, slug: string): Promise<void> {
  await executor.update(team).set({ previousSlug: null }).where(eq(team.previousSlug, slug));
  await executor
    .update(workspace)
    .set({ previousSlug: null })
    .where(eq(workspace.previousSlug, slug));
}

// The previous slug an update that sets `slug` leaves: the slug it replaces. Only the last
// change is kept, and setting the same slug again keeps the one there.
export function previousSlugAfter(table: typeof team | typeof workspace, slug: string): SQL {
  return sql`CASE WHEN ${table.slug} = ${slug} THEN ${table.previousSlug} ELSE ${table.slug} END`;
}

// The start of a slug made from Latin text: lower case, every run of other characters one
// dash, from the first letter, at most 36 characters so a dash and a suffix still fit.
export function slugStem(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, 36)
    .replace(/-+$/, '');
}

// A slug no team or workspace has or redirects from: the stem, or one with a random suffix
// when the stem is too short, reserved, taken or a redirect. A slug made for someone never
// ends a redirect; a slug they type may. Call it in the transaction that writes the slug.
export async function freeSlug(executor: DbExecutor, stem: string): Promise<string> {
  const valid = new RegExp(SLUG_PATTERN);
  let candidate = stem;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await lockSlug(executor, candidate);
    const free =
      valid.test(candidate) &&
      !isReservedSlug(candidate) &&
      !(await slugTaken(executor, candidate)) &&
      !(await slugRedirects(executor, candidate));
    if (free) break;
    candidate = `${stem}-${100 + randomInt(900)}`;
  }
  return candidate;
}
