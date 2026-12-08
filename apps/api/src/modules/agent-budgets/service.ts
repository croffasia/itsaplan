import { db, getSetting, project, setSetting, team, teamMember, user } from '@repo/db';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import { ownPrices, workspaceScope } from '#modules/agents/core/runtime/analytics';
import { spansTableExists } from '#modules/agents/core/runtime/store';
import { fold, usageBy } from '#modules/agent-analytics-extras/service';

// Monthly limits on what a workspace's internal agents spend on models, in USD: one for the
// whole workspace and any number for its teams, projects and people. Spend is the cost of the
// model calls in the traces since the start of the UTC month, priced as the agent dashboard
// prices them; a call no price names counts nothing. Once a limit is reached, new work it
// covers is refused (setRunRefusal) until the month turns or the limit is raised.
//
// The limits are kept in app_setting under one key per workspace, so the edition adds no
// table. Traces past the retention window are gone, so a retention under a month undercounts.

export const BUDGET_SCOPES = ['team', 'project', 'person'] as const;
export type BudgetScope = (typeof BUDGET_SCOPES)[number];

export interface BudgetLimit {
  scope: BudgetScope;
  // A team or project id, or a user id.
  targetId: string;
  limitUsd: number;
}

interface StoredBudgets {
  workspaceLimitUsd: number | null;
  budgets: BudgetLimit[];
}

const settingKey = (workspaceId: number) => `zuna:agent-budgets:${workspaceId}`;

export async function readBudgets(workspaceId: number): Promise<StoredBudgets> {
  return (
    (await getSetting<StoredBudgets>(settingKey(workspaceId))) ?? {
      workspaceLimitUsd: null,
      budgets: [],
    }
  );
}

export function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function monthEnd(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export interface Spent {
  workspace: number;
  team: Map<string, number>;
  project: Map<string, number>;
  person: Map<string, number>;
}

async function spentThisMonth(workspaceId: number): Promise<Spent> {
  const scope = await workspaceScope(workspaceId);
  const empty: Spent = { workspace: 0, team: new Map(), project: new Map(), person: new Map() };
  if (scope.teamIds.length === 0 || !(await spansTableExists())) return empty;
  const from = monthStart();
  const [own, teams, projects, people] = await Promise.all([
    ownPrices(scope),
    usageBy(scope, from, sql`runs.team_id::text`),
    usageBy(scope, from, sql`runs.project_id::text`),
    usageBy(scope, from, sql`coalesce(runs.metadata->>'userId', ar.requested_by_user_id)`),
  ]);
  const costs = (rows: typeof teams) =>
    new Map([...fold(rows, own)].map(([key, spend]) => [key, spend.cost ?? 0]));
  const team = costs(teams);
  return {
    workspace: [...team.values()].reduce((sum, cost) => sum + cost, 0),
    team,
    project: costs(projects),
    person: costs(people),
  };
}

// Every run asks before it starts, so the spend of a workspace is kept for a minute. A
// replica that just let a run through sees the run's cost at most this much later.
const SPENT_TTL_MS = 60_000;
const spentCache = new Map<number, { at: number; spent: Promise<Spent> }>();

export function cachedSpent(workspaceId: number): Promise<Spent> {
  const hit = spentCache.get(workspaceId);
  if (hit && Date.now() - hit.at < SPENT_TTL_MS) return hit.spent;
  const spent = spentThisMonth(workspaceId);
  spentCache.set(workspaceId, { at: Date.now(), spent });
  spent.catch(() => spentCache.delete(workspaceId));
  return spent;
}

export function forgetSpent(): void {
  spentCache.clear();
}

export interface Candidates {
  teams: { id: number; name: string }[];
  projects: { id: number; name: string; teamName: string }[];
  people: { id: string; name: string }[];
}

async function candidates(workspaceId: number): Promise<Candidates> {
  const [teams, projects, people] = await Promise.all([
    db
      .select({ id: team.id, name: team.name })
      .from(team)
      .where(eq(team.workspaceId, workspaceId))
      .orderBy(team.name),
    db
      .select({ id: project.id, name: project.name, teamName: team.name })
      .from(project)
      .innerJoin(team, eq(team.id, project.teamId))
      .where(eq(team.workspaceId, workspaceId))
      .orderBy(project.name),
    db
      .selectDistinct({ id: user.id, name: user.name })
      .from(teamMember)
      .innerJoin(team, eq(team.id, teamMember.teamId))
      .innerJoin(user, eq(user.id, teamMember.userId))
      .where(and(eq(team.workspaceId, workspaceId), ne(teamMember.role, 'agent')))
      .orderBy(user.name),
  ]);
  return { teams, projects, people };
}

export interface BudgetView {
  from: string;
  to: string;
  workspace: { limitUsd: number | null; spentUsd: number; forecastUsd: number };
  budgets: (BudgetLimit & { name: string; spentUsd: number })[];
  candidates: Candidates;
}

// What the month's spend comes to at its current pace.
function forecast(spent: number, now = new Date()): number {
  const from = monthStart(now).getTime();
  const elapsed = Math.max(now.getTime() - from, 60 * 60 * 1000);
  return (spent / elapsed) * (monthEnd(now).getTime() - from);
}

export async function getBudgetView(workspaceId: number): Promise<BudgetView> {
  const [stored, spent, options] = await Promise.all([
    readBudgets(workspaceId),
    spentThisMonth(workspaceId),
    candidates(workspaceId),
  ]);
  const names = {
    team: new Map(options.teams.map((entry) => [String(entry.id), entry.name])),
    project: new Map(options.projects.map((entry) => [String(entry.id), entry.name])),
    person: new Map(options.people.map((entry) => [entry.id, entry.name])),
  };
  return {
    from: iso(monthStart()),
    to: iso(monthEnd()),
    workspace: {
      limitUsd: stored.workspaceLimitUsd,
      spentUsd: spent.workspace,
      forecastUsd: forecast(spent.workspace),
    },
    budgets: stored.budgets.map((budget) => ({
      ...budget,
      name: names[budget.scope].get(budget.targetId) ?? '',
      spentUsd: spent[budget.scope].get(budget.targetId) ?? 0,
    })),
    candidates: options,
  };
}

export async function setBudgets(workspaceId: number, next: StoredBudgets): Promise<void> {
  const options = await candidates(workspaceId);
  const known = {
    team: new Set(options.teams.map((entry) => String(entry.id))),
    project: new Set(options.projects.map((entry) => String(entry.id))),
    person: new Set(options.people.map((entry) => entry.id)),
  };
  const seen = new Set<string>();
  for (const budget of next.budgets) {
    if (!known[budget.scope].has(budget.targetId)) {
      throw new HttpError(400, `The ${budget.scope} ${budget.targetId} is not in this workspace`);
    }
    const key = `${budget.scope}:${budget.targetId}`;
    if (seen.has(key)) throw new HttpError(400, `The ${budget.scope} has two budgets`);
    seen.add(key);
  }
  await setSetting(settingKey(workspaceId), next);
}

// The reason new work is refused, or null while every budget it falls under has money left.
export async function budgetRefusal(work: {
  teamId: number;
  projectId: number;
  userId: string | null;
}): Promise<string | null> {
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(inArray(team.id, [work.teamId]));
  if (!row) return null;
  const stored = await readBudgets(row.workspaceId);
  if (stored.workspaceLimitUsd == null && stored.budgets.length === 0) return null;
  const spent = await cachedSpent(row.workspaceId);
  if (stored.workspaceLimitUsd != null && spent.workspace >= stored.workspaceLimitUsd) {
    return "The workspace's AI budget for this month is spent";
  }
  const covering: Record<BudgetScope, string | null> = {
    team: String(work.teamId),
    project: String(work.projectId),
    person: work.userId,
  };
  for (const budget of stored.budgets) {
    if (covering[budget.scope] !== budget.targetId) continue;
    if ((spent[budget.scope].get(budget.targetId) ?? 0) >= budget.limitUsd) {
      return `The AI budget of this ${budget.scope} for this month is spent`;
    }
  }
  return null;
}
