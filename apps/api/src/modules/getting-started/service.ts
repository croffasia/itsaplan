import { savedLocales } from '@repo/auth';
import { db, issueCycle, project, teamMember, user } from '@repo/db';
import { DEFAULT_LOCALE, type Locale } from '@repo/mailer';
import { and, eq } from 'drizzle-orm';
import { listColumns } from '#modules/columns/service';
import { createCycle } from '#modules/cycles/service';
import { addDocumentIssueLink } from '#modules/documents/links';
import { createDocument } from '#modules/documents/service';
import { projectSpace, type DocumentSpace } from '#modules/documents/space';
import { createInitiative, projectPlace } from '#modules/initiatives/service';
import { createChecklist, createChecklistItems } from '#modules/issues/checklists';
import { createIssue, updateIssue } from '#modules/issues/service';
import { listIssueTypes } from '#modules/issue-types/service';
import { updateProjectPreferences } from '#modules/projects/preferences';
import { createProject, type ProjectRow } from '#modules/projects/service';
import { GUIDE_TEXTS } from './texts';
import type { GuideIssue, GuideLinks, GuidePage, GuidePageText, GuideTexts } from './texts/types';

const KEY = 'START';
const CYCLE_DAYS = 14;
const DAY_MS = 86_400_000;

interface GuideIssuePlan {
  key: GuideIssue;
  priority?: string;
  // It waits in the backlog with nobody on it, outside the sample initiative and cycle, so it
  // does not read as something left to do.
  optional?: true;
  // The Docs pages attached to it. Its description names them.
  pages?: GuidePage[];
}

export interface Guide {
  // In the order of the board.
  issues: GuideIssuePlan[];
  texts: (locale: Locale) => GuideTexts;
}

export const CORE_GUIDE: Guide = {
  issues: [
    { key: 'board', pages: ['basics'] },
    { key: 'signUp', priority: 'urgent', pages: ['instance'] },
    { key: 'email', priority: 'high' },
    { key: 'team', priority: 'medium', pages: ['access', 'teams'] },
    { key: 'project', priority: 'medium', pages: ['setup'] },
    { key: 'initiatives' },
    { key: 'cycles' },
    { key: 'agent', pages: ['agents'] },
    { key: 'repository', optional: true },
  ],
  texts: (locale) => GUIDE_TEXTS[locale],
};

// In the order of the page tree.
const PAGES: { key: GuidePage; icon: string }[] = [
  { key: 'basics', icon: '🧭' },
  { key: 'teams', icon: '👥' },
  { key: 'access', icon: '🔑' },
  { key: 'agents', icon: '🤖' },
  { key: 'setup', icon: '🛠️' },
  { key: 'instance', icon: '🛡️' },
  { key: 'hosting', icon: '☁️' },
];

let current: Guide | null = CORE_GUIDE;

// What the guide project holds, or null for no project. A build whose instance settings differ
// puts its own guide here at startup.
export function setGuide(next: Guide | null): void {
  current = next;
}

const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const markdown = (blocks: (string | string[])[]) =>
  blocks.map((block) => (Array.isArray(block) ? block.join('\n') : block)).join('\n\n');

async function isFirstAccount(userId: string): Promise<boolean> {
  const [account] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId));
  return account?.role === 'god' && (await db.$count(project)) === 0;
}

function guideLinks(guide: ProjectRow, initiativeId: number, cycleId: number): GuideLinks {
  const teamPath = `/${guide.workspaceSlug}/${guide.teamRef}`;
  return {
    workspaceSettings: `/${guide.workspaceSlug}/settings/info`,
    teamSettings: `${teamPath}/settings`,
    teamProjects: `${teamPath}/settings/projects`,
    teamMembers: `${teamPath}/settings/members`,
    projectRoles: `${teamPath}/settings/roles`,
    integrations: `${teamPath}/settings/integrations`,
    agents: `${teamPath}/settings/ai-agents`,
    agentTools: `${teamPath}/settings/agent-tools`,
    agentSkills: `${teamPath}/settings/agent-skills`,
    agentRuns: `${teamPath}/settings/queue`,
    agentUsage: `${teamPath}/settings/analytics`,
    authentication: '/god/authentication',
    authProvider: '/god/auth-provider',
    emailProvider: '/god/email',
    users: '/god/users',
    systemRoles: '/god/roles',
    storage: '/god/storage',
    instanceGeneral: '/god/general',
    initiative: `${teamPath}/${KEY}/initiatives/${initiativeId}`,
    cycle: `${teamPath}/${KEY}/cycles/${cycleId}`,
  };
}

async function createPages(
  space: DocumentSpace,
  pages: Record<GuidePage, GuidePageText>,
  userId: string,
): Promise<Map<GuidePage, number>> {
  const ids = new Map<GuidePage, number>();
  for (const { key, icon } of PAGES) {
    const { title, content } = pages[key];
    const page = await createDocument({ space, userId, title, content: markdown(content), icon });
    ids.set(key, page.id);
  }
  return ids;
}

// Gives the first account of an instance a project that explains the app, in the account's
// language, so it does not start on an empty one.
export async function createGettingStarted(account: { id: string }): Promise<void> {
  if (!current || !(await isFirstAccount(account.id))) return;
  const [own] = await db
    .select({ teamId: teamMember.teamId })
    .from(teamMember)
    .where(and(eq(teamMember.userId, account.id), eq(teamMember.role, 'owner')))
    .limit(1);
  if (!own) return;

  const locale = (await savedLocales([account.id])).get(account.id) ?? DEFAULT_LOCALE;
  const texts = current.texts(locale);
  const guide = await createProject({ key: KEY, ...texts.project }, account.id, own.teamId);
  await updateProjectPreferences(guide.id, account.id, { isFavorite: true });
  // The time zone of the account comes after its sign-up, and west of UTC it can still be
  // yesterday. The cycle starts then, so it runs in any zone.
  const period = {
    start: isoDate(Date.now() - DAY_MS),
    end: isoDate(Date.now() + (CYCLE_DAYS - 2) * DAY_MS),
  };
  const initiative = await createInitiative(
    await projectPlace(guide.id),
    {
      title: texts.initiative.title,
      description: markdown(texts.initiative.description),
      status: 'active',
      ownerUserId: account.id,
      startDate: period.start,
      targetDate: period.end,
    },
    account.id,
  );
  const cycle = await createCycle(
    { projectId: guide.id },
    { ...texts.cycle, startDate: period.start, endDate: period.end },
  );

  const links = guideLinks(guide, initiative.id, cycle.id);
  const space = projectSpace(guide);
  const pageIds = await createPages(space, texts.pages(links), account.id);
  const columns = await listColumns(guide.id);
  const columnId = (stateType: string) => columns.find((one) => one.stateType === stateType)!.id;
  const typeId = (await listIssueTypes(guide.id)).find((type) => type.isDefault)?.id;
  const issues = texts.issues(links);
  // Added from the last to the first: a list of recent issues, as on Home, then starts with the
  // first step. The board orders by position, so each is put above the ones added before it.
  for (const [index, { key, priority, optional, pages: attached = [] }] of [
    ...current.issues.entries(),
  ].reverse()) {
    const { title, description, steps } = issues[key];
    const created = await createIssue(
      guide,
      {
        title,
        description: markdown(description),
        typeId,
        priority,
        columnId: columnId(optional ? 'backlog' : 'unstarted'),
        ...(optional
          ? {}
          : { assigneeUserId: account.id, initiativeId: initiative.id, cycleId: cycle.id }),
      },
      account.id,
    );
    await updateIssue(created.id, { position: (index + 1) * 1000 }, account.id);
    const checklist = await createChecklist(created.id, texts.checklist, account.id);
    await createChecklistItems(
      checklist.id,
      steps.map((content) => ({ content })),
      account.id,
    );
    for (const page of attached) {
      await addDocumentIssueLink({
        space,
        documentId: pageIds.get(page)!,
        issueId: created.id,
        userId: account.id,
        headers: new Headers(),
      });
    }
  }
  // The cycle began the day before, and its report would count them all as added later.
  await db
    .update(issueCycle)
    .set({ enteredAt: new Date(period.start) })
    .where(eq(issueCycle.cycleId, cycle.id));
}
