import { randomInt } from 'node:crypto';
import { and, eq, ne } from 'drizzle-orm';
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

// A slug no team or workspace has: the stem, or one with a random suffix when the stem is
// too short, reserved or taken.
export async function freeSlug(executor: DbExecutor, stem: string): Promise<string> {
  const valid = new RegExp(SLUG_PATTERN);
  let candidate = stem;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const free =
      valid.test(candidate) &&
      !isReservedSlug(candidate) &&
      !(await slugTaken(executor, candidate));
    if (free) break;
    candidate = `${stem}-${100 + randomInt(900)}`;
  }
  return candidate;
}
