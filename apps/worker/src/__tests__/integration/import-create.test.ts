import { describe, it, expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  db,
  workspace,
  team,
  project,
  projectColumn,
  issue,
  issueActivity,
  issueStatus,
  importJob,
  importRecord,
  issueLabel,
  issueWatcher,
  issueChecklist,
  issueChecklistItem,
  customField,
  issueFieldValue,
  issueFieldOption,
  customFieldOption,
  projectMember,
  user,
  userPreference,
  cycle,
  issueType,
  initiative,
  initiativeLabel,
  issueWorklog,
  label,
  labelGroup,
} from '@repo/db';
import { and, eq } from 'drizzle-orm';
import {
  insertDiscoveredIds,
  createLocalIssueAndRecord,
  createLocalComment,
  upsertImportRecord,
  findImportRecord,
  type ClaimedImportJob,
} from '../../import-store';
import { runCreate } from '../../import-worker';
import type { SourceReader } from '../../reader';
import type { CanonicalComment, CanonicalInitiative, CanonicalIssue } from '../../canonical';
import { ImportLogBuffer } from '../../import-log';

const log = new ImportLogBuffer();

// Like import-rewrite's tests: the job row is 'paused' so no other test's
// claimDueImportJobs picks it up, and runCreate is called directly with the job
// as the worker would have claimed it.

async function makeCreateJob(): Promise<ClaimedImportJob> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Importers', slug: `importers-${crypto.randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Importers' })
    .returning({ id: team.id });
  const [projectRow] = await db
    .insert(project)
    .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Imported' })
    .returning({ id: project.id });
  await db
    .insert(projectColumn)
    .values({ projectId: projectRow!.id, name: 'Backlog', position: 1 });
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: 'Importer', email: `${userId}@example.test` });
  const [jobRow] = await db
    .insert(importJob)
    .values({
      projectId: projectRow!.id,
      createdByUserId: userId,
      source: 'plane',
      phase: 'create',
      status: 'paused',
    })
    .returning({ id: importJob.id });
  return {
    id: jobRow!.id,
    projectId: projectRow!.id,
    source: 'plane',
    phase: 'create',
    status: 'paused',
    config: {},
    cursor: {},
    attempts: 0,
    credentialCiphertext: null,
    credentialIv: null,
    credentialAuthTag: null,
    timezone: 'UTC',
  };
}

const ISSUE: CanonicalIssue = {
  sourceId: 'issue-1',
  sequenceId: 1,
  title: 'Imported issue',
  descriptionMarkdown: '',
  stateSourceId: 'state-1',
  assigneeEmail: null,
  watcherEmails: [],
  labelSourceIds: [],
  cycleSourceId: null,
  parentSourceId: null,
  priority: null,
  startDate: null,
  dueDate: null,
  customFields: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  archivedAt: null,
};

const COMMENTS: CanonicalComment[] = [
  {
    sourceId: 'comment-1',
    authorEmail: null,
    authorName: 'Ada',
    bodyMarkdown: 'First',
    createdAt: '2026-01-02T00:00:00Z',
    replyToSourceId: null,
  },
  {
    sourceId: 'comment-2',
    authorEmail: null,
    authorName: 'Ada',
    bodyMarkdown: 'Second',
    createdAt: '2026-01-03T00:00:00Z',
    replyToSourceId: null,
  },
];

// Create never resolves a download, so the stub leaves that method out.
type CreateReader = Pick<
  SourceReader,
  | 'listStates'
  | 'listLabels'
  | 'listCycles'
  | 'listCustomFields'
  | 'listIssues'
  | 'getIssue'
  | 'listIssueRelations'
  | 'listIssueComments'
  | 'listIssueAttachments'
  | 'listIssueChecklists'
>;

function readerWithFlakyComments(): SourceReader {
  let commentReads = 0;
  const reader: CreateReader = {
    listStates: async () => [],
    listLabels: async () => [],
    listCycles: async () => [],
    listCustomFields: async () => [],
    listIssues: async () => ({ items: [ISSUE], cursor: null }),
    getIssue: async () => ISSUE,
    listIssueRelations: async () => [],
    listIssueComments: async () => {
      commentReads += 1;
      if (commentReads === 1) throw new Error('source returned 503');
      return COMMENTS;
    },
    listIssueAttachments: async () => [],
    listIssueChecklists: async () => [],
  };
  return reader as SourceReader;
}

function readerForIssues(issues: CanonicalIssue[]): SourceReader {
  return {
    describeSource: async () => ({ name: 'Source project', url: null }),
    listStates: async () => [],
    listLabels: async () => [],
    listCycles: async () => [],
    listCustomFields: async () => [],
    listIssues: async () => ({ items: issues, cursor: null }),
    getIssue: async (id) => issues.find((item) => item.sourceId === id)!,
    listIssueRelations: async () => [],
    listIssueComments: async () => COMMENTS,
    listIssueAttachments: async () => [],
    listIssueChecklists: async () => [],
    resolveAttachmentDownload: async () => {
      throw new Error('Create must not download attachments');
    },
  };
}

async function seedMappedIssue(job: ClaimedImportJob): Promise<number> {
  const [column] = await db
    .select({ id: projectColumn.id })
    .from(projectColumn)
    .where(eq(projectColumn.projectId, job.projectId));
  return createLocalIssueAndRecord(job.id, ISSUE.sourceId, String(ISSUE.sequenceId), {
    projectId: job.projectId,
    columnId: column!.id,
    cycleId: null,
    parentId: null,
    assigneeUserId: null,
    title: 'Locally edited title',
    description: 'Keep local description',
    priority: null,
    startDate: null,
    dueDate: null,
  });
}

async function addProjectMember(projectId: number, email: string): Promise<string> {
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: email, email });
  await db.insert(projectMember).values({ projectId, userId, role: 'member' });
  return userId;
}

describe('runCreate', () => {
  for (const deleted of ['past', 'current']) {
    it(`keeps the timeline when a mapped ${deleted} column was deleted`, async () => {
      const job = await makeCreateJob();
      const [backlog] = await db
        .select()
        .from(projectColumn)
        .where(eq(projectColumn.projectId, job.projectId));
      const [removed] = await db
        .insert(projectColumn)
        .values({ projectId: job.projectId, name: 'Removed', position: 2 })
        .returning();
      const kept = deleted === 'past' ? 'current' : 'past';
      await upsertImportRecord(job.id, 'state', kept, 'state', backlog!.id);
      await upsertImportRecord(job.id, 'state', deleted, 'state', removed!.id);
      await db.delete(projectColumn).where(eq(projectColumn.id, removed!.id));
      await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);
      const reader = readerForIssues([{ ...ISSUE, stateSourceId: 'current' }]);
      const changed = '2026-01-03T00:00:00Z';
      reader.listIssueStatusHistory = async () => [
        { stateSourceId: 'past', enteredAt: ISSUE.createdAt! },
        { stateSourceId: 'current', enteredAt: changed },
      ];
      const warnings = new ImportLogBuffer();
      await runCreate(job, reader, warnings);

      const record = await findImportRecord(job.id, 'issue', ISSUE.sourceId);
      const history = await db
        .select()
        .from(issueStatus)
        .where(eq(issueStatus.issueId, record!.localId!))
        .orderBy(issueStatus.enteredAt);
      expect(history).toMatchObject([
        {
          columnId: deleted === 'past' ? null : backlog!.id,
          enteredAt: new Date(ISSUE.createdAt!),
          leftAt: new Date(changed),
        },
        { columnId: backlog!.id, enteredAt: new Date(changed), leftAt: null },
      ]);
      expect(warnings.drain()).toContainEqual(
        expect.objectContaining({ level: 'warn', message: expect.stringContaining('column') }),
      );
    });
  }

  it('uses states, labels and custom fields beyond the first page for the first issue', async () => {
    const job = await makeCreateJob();
    // Only the last record of each kind still exists at the source when Create reads it.
    const missing = Array.from({ length: 1000 }, (_, i) => `missing-${i}`);
    await insertDiscoveredIds(job.id, 'state', [...missing, ISSUE.stateSourceId]);
    await insertDiscoveredIds(job.id, 'label', [...missing, 'label-web']);
    await insertDiscoveredIds(job.id, 'custom_field', [...missing, 'field-spec']);
    await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);
    const reader = readerForIssues([
      {
        ...ISSUE,
        labelSourceIds: ['label-web'],
        customFields: [{ fieldSourceId: 'field-spec', value: 'Draft' }],
      },
    ]);
    reader.listIssueComments = async () => [];
    reader.listStates = async () => [
      { sourceId: ISSUE.stateSourceId, name: 'Review', category: 'started' },
    ];
    reader.listLabels = async () => [{ sourceId: 'label-web', name: 'Web' }];
    reader.listCustomFields = async () => [
      { sourceId: 'field-spec', name: 'Spec', fieldType: 'text', options: [] },
    ];

    await runCreate(job, reader, log);

    const rows = await db
      .select({ state: projectColumn.name, label: label.name, spec: issueFieldValue.valueText })
      .from(issue)
      .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
      .leftJoin(issueLabel, eq(issueLabel.issueId, issue.id))
      .leftJoin(label, eq(label.id, issueLabel.labelId))
      .leftJoin(issueFieldValue, eq(issueFieldValue.issueId, issue.id))
      .where(eq(issue.projectId, job.projectId));
    expect(rows).toEqual([{ state: 'Review', label: 'Web', spec: 'Draft' }]);
  });

  it('creates custom fields, checklists, watchers and an archived issue, once across a retry', async () => {
    const job = await makeCreateJob();
    const ada = await addProjectMember(job.projectId, `ada-${job.id}@example.test`);
    const bob = await addProjectMember(job.projectId, `bob-${job.id}@example.test`);
    const archived: CanonicalIssue = {
      ...ISSUE,
      assigneeEmail: `ada-${job.id}@example.test`,
      watcherEmails: [`bob-${job.id}@example.test`, 'stranger@example.test'],
      customFields: [
        { fieldSourceId: 'field-size', value: 'L' },
        { fieldSourceId: 'field-points', value: 3 },
        { fieldSourceId: 'field-missing', value: 'lost' },
      ],
      archivedAt: '2026-01-05T00:00:00Z',
    };
    await insertDiscoveredIds(job.id, 'issue', [archived.sourceId]);
    await insertDiscoveredIds(job.id, 'custom_field', ['field-size', 'field-points']);
    const reader = readerForIssues([archived]);
    reader.listIssueComments = async () => [];
    reader.listCustomFields = async () => [
      { sourceId: 'field-size', name: 'Size', fieldType: 'select', options: ['S', 'L'] },
      { sourceId: 'field-points', name: 'Points', fieldType: 'number', options: [] },
    ];
    reader.listIssueChecklists = async () => [
      {
        sourceId: 'checklist-1',
        title: 'Checklist',
        items: [
          { content: 'First', done: true },
          { content: 'Second', done: false },
        ],
      },
      { sourceId: 'checklist-2', title: 'Checklist', items: [] },
    ];

    await runCreate(job, reader, log);
    await runCreate(job, reader, log);

    const [created] = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    expect(created!.assigneeUserId).toBe(ada);
    expect(created!.archivedAt).toEqual(new Date('2026-01-05T00:00:00Z'));
    const watchers = await db
      .select({ userId: issueWatcher.userId })
      .from(issueWatcher)
      .where(eq(issueWatcher.issueId, created!.id));
    expect(watchers.map((w) => w.userId).sort()).toEqual([ada, bob].sort());

    const fields = await db
      .select({ id: customField.id, name: customField.name, fieldType: customField.fieldType })
      .from(customField)
      .where(eq(customField.projectId, job.projectId))
      .orderBy(customField.position);
    expect(fields.map(({ name, fieldType }) => [name, fieldType])).toEqual([
      ['Size', 'select'],
      ['Points', 'number'],
    ]);
    const options = await db
      .select({ value: customFieldOption.value })
      .from(customFieldOption)
      .where(eq(customFieldOption.fieldId, fields[0]!.id))
      .orderBy(customFieldOption.position);
    expect(options.map((o) => o.value)).toEqual(['S', 'L']);
    const [picked] = await db
      .select({ value: customFieldOption.value })
      .from(issueFieldOption)
      .innerJoin(customFieldOption, eq(customFieldOption.id, issueFieldOption.optionId))
      .where(eq(issueFieldOption.issueId, created!.id));
    expect(picked!.value).toBe('L');
    const values = await db
      .select({ valueNumber: issueFieldValue.valueNumber })
      .from(issueFieldValue)
      .where(eq(issueFieldValue.issueId, created!.id));
    expect(values.map((v) => Number(v.valueNumber))).toEqual([3]);

    const checklists = await db
      .select()
      .from(issueChecklist)
      .where(eq(issueChecklist.issueId, created!.id))
      .orderBy(issueChecklist.position);
    expect(checklists.map((c) => c.title)).toEqual(['Checklist', 'Checklist']);
    const items = await db
      .select({ content: issueChecklistItem.content, done: issueChecklistItem.done })
      .from(issueChecklistItem)
      .where(eq(issueChecklistItem.checklistId, checklists[0]!.id))
      .orderBy(issueChecklistItem.position);
    expect(items).toEqual([
      { content: 'First', done: true },
      { content: 'Second', done: false },
    ]);
  });

  it('does not make an assignee who turned auto-subscribe off watch the issue', async () => {
    const job = await makeCreateJob();
    const email = `ada-${job.id}@example.test`;
    const ada = await addProjectMember(job.projectId, email);
    await db.insert(userPreference).values({ userId: ada, autoWatch: false });
    await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);

    await runCreate(job, readerForIssues([{ ...ISSUE, assigneeEmail: email }]), log);

    const [created] = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    expect(created!.assigneeUserId).toBe(ada);
    expect(await db.$count(issueWatcher, eq(issueWatcher.issueId, created!.id))).toBe(0);
  });

  it('creates no parallel cycles: the issues of one go to the cycle that runs those days', async () => {
    const job = await makeCreateJob();
    await insertDiscoveredIds(job.id, 'cycle', ['app', 's2', 's1']);
    await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);
    const reader = readerForIssues([{ ...ISSUE, cycleSourceId: 'app' }]);
    reader.listCycles = async () => [
      { sourceId: 'app', name: 'App', startDate: '2020-01-20', endDate: '2020-02-05' },
      { sourceId: 's2', name: 'Sprint 2', startDate: '2020-01-15', endDate: '2020-01-28' },
      { sourceId: 's1', name: 'Sprint 1', startDate: '2020-01-01', endDate: '2020-01-15' },
    ];
    const jobLog = new ImportLogBuffer();

    await runCreate(job, reader, jobLog);

    const cycles = await db
      .select({ id: cycle.id, name: cycle.name, start: cycle.startDate, end: cycle.endDate })
      .from(cycle)
      .where(eq(cycle.projectId, job.projectId))
      .orderBy(cycle.startDate);
    expect(cycles).toEqual([
      { id: expect.any(Number), name: 'Sprint 1', start: '2020-01-01', end: '2020-01-14' },
      { id: expect.any(Number), name: 'Sprint 2', start: '2020-01-15', end: '2020-01-28' },
    ]);
    const [created] = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    expect(created!.cycleId).toBe(cycles[1]!.id);
    expect(jobLog.drain().map((line) => line.message)).toContain(
      'Cycle "App" runs at the same time as "Sprint 2", and a project has one cycle at a time, so its issues go to "Sprint 2"',
    );
  });

  it('leaves out estimates and time entries too large to store', async () => {
    const job = await makeCreateJob();
    const email = `ada-${job.id}@example.test`;
    await addProjectMember(job.projectId, email);
    const huge = { ...ISSUE, estimatePoints: 1.5e308, estimateMinutes: 3e9 };
    await insertDiscoveredIds(job.id, 'issue', [huge.sourceId]);
    const reader = readerForIssues([huge]);
    reader.listIssueComments = async () => [];
    reader.listIssueWorklogs = async () => [
      { sourceId: 'w-1', authorEmail: email, minutes: 3e9, spentOn: '2026-01-03', note: null },
    ];

    await runCreate(job, reader, new ImportLogBuffer());

    const [created] = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    expect(created).toMatchObject({ estimatePoints: null, estimateMinutes: null });
    expect(
      await db.select().from(issueWorklog).where(eq(issueWorklog.issueId, created!.id)),
    ).toHaveLength(0);
  });

  it('leaves out a time entry on a day that does not exist', async () => {
    const job = await makeCreateJob();
    const email = `ada-${job.id}@example.test`;
    await addProjectMember(job.projectId, email);
    await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);
    const reader = readerForIssues([ISSUE]);
    reader.listIssueComments = async () => [];
    const entry = { authorEmail: email, minutes: 30, note: null };
    reader.listIssueWorklogs = async () => [
      { ...entry, sourceId: 'w-feb-30', spentOn: '2026-02-30' },
      { ...entry, sourceId: 'w-leap-day', spentOn: '2028-02-29' },
    ];

    await runCreate(job, reader, new ImportLogBuffer());

    const [created] = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    const worklogs = await db
      .select({ spentOn: issueWorklog.spentOn })
      .from(issueWorklog)
      .where(eq(issueWorklog.issueId, created!.id));
    expect(worklogs).toEqual([{ spentOn: '2028-02-29' }]);
  });

  it('leaves out a date field value on a day that does not exist', async () => {
    const job = await makeCreateJob();
    const dated = { ...ISSUE, customFields: [{ fieldSourceId: 'f-review', value: '2026-02-30' }] };
    await insertDiscoveredIds(job.id, 'issue', [dated.sourceId]);
    await insertDiscoveredIds(job.id, 'custom_field', ['f-review']);
    const reader = readerForIssues([dated]);
    reader.listIssueComments = async () => [];
    reader.listCustomFields = async () => [
      { sourceId: 'f-review', name: 'Review on', fieldType: 'date', options: [] },
    ];

    await runCreate(job, reader, new ImportLogBuffer());

    const [created] = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    expect(
      await db.select().from(issueFieldValue).where(eq(issueFieldValue.issueId, created!.id)),
    ).toHaveLength(0);
  });

  it('creates issue types, initiatives, estimates, time entries and the other field types', async () => {
    const job = await makeCreateJob();
    const adaEmail = `ada-${job.id}@example.test`;
    const ada = await addProjectMember(job.projectId, adaEmail);
    const epic: CanonicalInitiative = {
      sourceId: 'epic-1',
      title: 'Checkout',
      descriptionMarkdown: 'Epic text',
      status: 'active',
      ownerEmail: adaEmail,
      priority: 'high',
      startDate: '2026-01-01',
      targetDate: '2026-02-01',
      labelSourceIds: ['label-web'],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
    };
    const story: CanonicalIssue = {
      ...ISSUE,
      typeSourceId: 'type-story',
      initiativeSourceId: 'epic-1',
      estimatePoints: 5,
      estimateMinutes: 90.4,
      labelSourceIds: ['label-web'],
      customFields: [
        { fieldSourceId: 'f-platforms', value: ['iOS', 'Web'] },
        { fieldSourceId: 'f-review', value: '2026-03-04' },
        { fieldSourceId: 'f-reviewer', value: adaEmail.toUpperCase() },
        { fieldSourceId: 'f-spec', value: 'https://example.com/spec' },
      ],
    };
    await insertDiscoveredIds(job.id, 'issue', [story.sourceId]);
    await insertDiscoveredIds(job.id, 'label', ['label-web']);
    await insertDiscoveredIds(job.id, 'issue_type', ['type-story']);
    await insertDiscoveredIds(job.id, 'initiative', ['epic-1']);
    await insertDiscoveredIds(job.id, 'custom_field', [
      'f-platforms',
      'f-review',
      'f-reviewer',
      'f-spec',
    ]);
    const reader = readerForIssues([story]);
    reader.listIssueComments = async () => [];
    reader.listLabels = async () => [{ sourceId: 'label-web', name: 'web', group: 'Components' }];
    reader.listIssueTypes = async () => [{ sourceId: 'type-story', name: 'Story' }];
    reader.listInitiatives = async () => [epic];
    reader.listCustomFields = async () => [
      {
        sourceId: 'f-platforms',
        name: 'Platforms',
        fieldType: 'multi_select',
        options: ['Android', 'iOS', 'Web'],
      },
      { sourceId: 'f-review', name: 'Review on', fieldType: 'date', options: [] },
      { sourceId: 'f-reviewer', name: 'Reviewer', fieldType: 'member', options: [] },
      { sourceId: 'f-spec', name: 'Spec', fieldType: 'url', options: [] },
    ];
    reader.listIssueWorklogs = async () => [
      {
        sourceId: 'w-1',
        authorEmail: adaEmail,
        minutes: 30,
        spentOn: '2026-01-03',
        note: 'Review',
      },
      {
        sourceId: 'w-2',
        authorEmail: 'stranger@example.test',
        minutes: 60,
        spentOn: '2026-01-03',
        note: null,
      },
    ];

    const jobLog = new ImportLogBuffer();
    await runCreate(job, reader, jobLog);
    await runCreate(job, reader, jobLog);

    expect(jobLog.drain()).toContainEqual({
      level: 'warn',
      message: 'A time entry was left out: its author is not a member of this project',
      count: 2,
      once: false,
    });
    const [created] = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    const [type] = await db.select().from(issueType).where(eq(issueType.id, created!.typeId!));
    expect(type!.name).toBe('Story');
    expect(Number(created!.estimatePoints)).toBe(5);
    expect(created!.estimateMinutes).toBe(90);

    const made = await db
      .select()
      .from(initiative)
      .innerJoin(project, eq(project.teamId, initiative.teamId))
      .where(eq(project.id, job.projectId))
      .then((rows) => rows.map((row) => row.initiative));
    expect(made).toHaveLength(1);
    expect(created!.initiativeId).toBe(made[0]!.id);
    expect(made[0]).toMatchObject({
      title: 'Checkout',
      description: 'Epic text',
      status: 'active',
      ownerUserId: ada,
      priority: 'high',
      startDate: '2026-01-01',
      targetDate: '2026-02-01',
    });
    const [labelled] = await db
      .select({ group: labelGroup.name })
      .from(initiativeLabel)
      .innerJoin(label, eq(label.id, initiativeLabel.labelId))
      .innerJoin(labelGroup, eq(labelGroup.id, label.groupId))
      .where(eq(initiativeLabel.initiativeId, made[0]!.id));
    expect(labelled!.group).toBe('Components');

    const worklogs = await db
      .select({
        userId: issueWorklog.userId,
        minutes: issueWorklog.minutes,
        note: issueWorklog.note,
      })
      .from(issueWorklog)
      .where(eq(issueWorklog.issueId, created!.id));
    expect(worklogs).toEqual([{ userId: ada, minutes: 30, note: 'Review' }]);
    const [tracking] = await db
      .select({
        points: project.pointsEstimateEnabled,
        time: project.timeEstimateEnabled,
        logging: project.timeLoggingEnabled,
      })
      .from(project)
      .where(eq(project.id, job.projectId));
    expect(tracking).toEqual({ points: true, time: true, logging: true });

    const picked = await db
      .select({ value: customFieldOption.value })
      .from(issueFieldOption)
      .innerJoin(customFieldOption, eq(customFieldOption.id, issueFieldOption.optionId))
      .where(eq(issueFieldOption.issueId, created!.id))
      .orderBy(customFieldOption.position);
    expect(picked.map((p) => p.value)).toEqual(['iOS', 'Web']);
    const values = await db
      .select({
        name: customField.name,
        date: issueFieldValue.valueDate,
        userId: issueFieldValue.valueUserId,
        text: issueFieldValue.valueText,
      })
      .from(issueFieldValue)
      .innerJoin(customField, eq(customField.id, issueFieldValue.fieldId))
      .where(eq(issueFieldValue.issueId, created!.id))
      .orderBy(customField.position);
    expect(values).toEqual([
      { name: 'Review on', date: '2026-03-04', userId: null, text: null },
      { name: 'Reviewer', date: null, userId: ada, text: null },
      { name: 'Spec', date: null, userId: null, text: 'https://example.com/spec' },
    ]);
  });

  it('reuses a field of the same name and type and adds the options it lacks', async () => {
    const job = await makeCreateJob();
    const [existing] = await db
      .insert(customField)
      .values({ projectId: job.projectId, name: 'Size', fieldType: 'select' })
      .returning({ id: customField.id });
    await db.insert(customFieldOption).values({ fieldId: existing!.id, value: 'S' });
    await db
      .insert(customField)
      .values({ projectId: job.projectId, name: 'Points', fieldType: 'text' });
    await insertDiscoveredIds(job.id, 'custom_field', ['field-size', 'field-points']);
    const reader = readerForIssues([]);
    reader.listCustomFields = async () => [
      { sourceId: 'field-size', name: 'Size', fieldType: 'select', options: ['S', 'L'] },
      { sourceId: 'field-points', name: 'Points', fieldType: 'number', options: [] },
    ];

    await runCreate(job, reader, log);

    expect(await findImportRecord(job.id, 'custom_field', 'field-size')).toEqual({
      localId: existing!.id,
    });
    const options = await db
      .select({ value: customFieldOption.value })
      .from(customFieldOption)
      .where(eq(customFieldOption.fieldId, existing!.id))
      .orderBy(customFieldOption.position);
    expect(options.map((o) => o.value)).toEqual(['S', 'L']);
    const points = await db
      .select({ fieldType: customField.fieldType })
      .from(customField)
      .where(and(eq(customField.projectId, job.projectId), eq(customField.name, 'Points')))
      .orderBy(customField.id);
    expect(points.map((p) => p.fieldType)).toEqual(['text', 'number']);
  });

  it("creates an issue's comments on the retry after its comment read failed", async () => {
    const job = await makeCreateJob();
    await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);
    const reader = readerWithFlakyComments();

    await expect(runCreate(job, reader, log)).rejects.toThrow('source returned 503');
    await runCreate(job, reader, log);

    const issues = await db
      .select({ id: issue.id })
      .from(issue)
      .where(eq(issue.projectId, job.projectId));
    expect(issues).toHaveLength(1);
    const comments = await db
      .select({ body: issueActivity.body })
      .from(issueActivity)
      .where(and(eq(issueActivity.issueId, issues[0]!.id), eq(issueActivity.kind, 'comment')));
    expect(comments.map((c) => c.body).sort()).toEqual(['First', 'Second']);
  });

  it('finishes labels, comments and attachment discovery after an issue mapping committed', async () => {
    const job = await makeCreateJob();
    await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);
    await insertDiscoveredIds(job.id, 'label', ['label-1']);
    const localId = await seedMappedIssue(job);
    const reader = readerForIssues([{ ...ISSUE, labelSourceIds: ['label-1'] }]);
    reader.listLabels = async () => [{ sourceId: 'label-1', name: 'Imported label' }];
    reader.listIssueAttachments = async () => [
      {
        sourceId: 'attachment-1',
        filename: 'note.txt',
        contentType: 'text/plain',
        sizeBytes: 4,
      },
    ];

    await runCreate(job, reader, log);
    const [savedJob] = await db.select().from(importJob).where(eq(importJob.id, job.id));
    await runCreate(
      { ...job, cursor: savedJob!.cursor as ClaimedImportJob['cursor'] },
      reader,
      log,
    );

    const issues = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    expect(issues).toHaveLength(1);
    expect(issues[0]!.id).toBe(localId);
    expect(issues[0]!.title).toBe('Locally edited title');
    expect(issues[0]!.description).toBe('Keep local description');
    const labels = await db.select().from(issueLabel).where(eq(issueLabel.issueId, localId));
    expect(labels).toHaveLength(1);
    const comments = await db
      .select()
      .from(issueActivity)
      .where(and(eq(issueActivity.issueId, localId), eq(issueActivity.kind, 'comment')));
    expect(comments.map((comment) => comment.body).sort()).toEqual(['First', 'Second']);
    expect(await findImportRecord(job.id, 'attachment', 'attachment-1')).toEqual({ localId: null });
  });

  it('keeps a comment the source closes to some people internal', async () => {
    const job = await makeCreateJob();
    await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);
    const reader = readerForIssues([ISSUE]);
    reader.listIssueComments = async () => [COMMENTS[0]!, { ...COMMENTS[1]!, internal: true }];
    await runCreate(job, reader, log);
    const comments = await db
      .select({ body: issueActivity.body, internal: issueActivity.internal })
      .from(issueActivity)
      .innerJoin(issue, eq(issue.id, issueActivity.issueId))
      .where(and(eq(issue.projectId, job.projectId), eq(issueActivity.kind, 'comment')))
      .orderBy(issueActivity.id);
    expect(comments).toEqual([
      { body: 'First', internal: false },
      { body: 'Second', internal: true },
    ]);
  });

  it('reuses an unmapped comment after a crash and keeps identical source comments distinct', async () => {
    const job = await makeCreateJob();
    await insertDiscoveredIds(job.id, 'issue', [ISSUE.sourceId]);
    const localId = await seedMappedIssue(job);
    const first = COMMENTS[0]!;
    const firstId = await createLocalComment(
      job.id,
      localId,
      null,
      first.authorName,
      first.bodyMarkdown,
      new Date(first.createdAt),
      null,
    );
    await upsertImportRecord(job.id, 'comment', first.sourceId, 'comment', firstId);
    const unmappedId = await createLocalComment(
      job.id,
      localId,
      null,
      first.authorName,
      first.bodyMarkdown,
      new Date(first.createdAt),
      null,
    );
    const reader = readerForIssues([ISSUE]);
    reader.listIssueComments = async () => [
      first,
      { ...first, sourceId: 'identical-comment' },
      { ...COMMENTS[1]!, replyToSourceId: 'identical-comment' },
    ];

    await runCreate(job, reader, log);
    const [savedJob] = await db.select().from(importJob).where(eq(importJob.id, job.id));
    await runCreate(
      { ...job, cursor: savedJob!.cursor as ClaimedImportJob['cursor'] },
      reader,
      log,
    );

    expect(await findImportRecord(job.id, 'comment', first.sourceId)).toEqual({ localId: firstId });
    expect(await findImportRecord(job.id, 'comment', 'identical-comment')).toEqual({
      localId: unmappedId,
    });
    const comments = await db
      .select()
      .from(issueActivity)
      .where(and(eq(issueActivity.issueId, localId), eq(issueActivity.kind, 'comment')));
    expect(comments).toHaveLength(3);
    expect(comments.find((comment) => comment.body === 'Second')!.replyToId).toBe(unmappedId);
  });

  it('replays an unfinished batch and advances only beyond fully completed batches', async () => {
    const job = await makeCreateJob();
    const issues = Array.from({ length: 16 }, (_, index) => ({
      ...ISSUE,
      sourceId: `batch-${index}`,
      sequenceId: index + 1,
    }));
    await insertDiscoveredIds(
      job.id,
      'issue',
      issues.map((item) => item.sourceId),
    );
    const reader = readerForIssues(issues);
    reader.listIssueComments = async () => [];
    let fail = true;
    const reads: string[] = [];
    reader.getIssue = async (id) => {
      reads.push(id);
      if (id === 'batch-1' && fail) throw new Error('interrupted batch');
      return issues.find((item) => item.sourceId === id)!;
    };
    await expect(runCreate(job, reader, log)).rejects.toThrow('interrupted batch');
    const [failedJob] = await db.select().from(importJob).where(eq(importJob.id, job.id));
    expect(failedJob!.cursor).toEqual({});
    fail = false;
    reads.length = 0;
    await runCreate(job, reader, log);
    expect(reads).toHaveLength(15);
    expect(reads[0]).toBe('batch-0');
    const [saved] = await db.select().from(importJob).where(eq(importJob.id, job.id));
    const records = await db
      .select()
      .from(importRecord)
      .where(and(eq(importRecord.importJobId, job.id), eq(importRecord.sourceEntityType, 'issue')))
      .orderBy(importRecord.id);
    expect(saved!.cursor).toEqual({ lastRecordId: records[14]!.id });
    job.cursor = saved!.cursor as ClaimedImportJob['cursor'];
    reads.length = 0;
    await runCreate(job, reader, log);
    expect(reads).toEqual(['batch-15']);
    const [last] = await db.select().from(importJob).where(eq(importJob.id, job.id));
    job.cursor = last!.cursor as ClaimedImportJob['cursor'];
    await runCreate(job, reader, log);
    const [finished] = await db.select().from(importJob).where(eq(importJob.id, job.id));
    expect(finished!.phase).toBe('link');
    const imported = await db.select().from(issue).where(eq(issue.projectId, job.projectId));
    expect(imported).toHaveLength(16);
  });

  it("logs a cycle the team's own cycles leave out, and the phase it goes on to", async () => {
    const job = await makeCreateJob();
    const [owner] = await db
      .select({ teamId: project.teamId })
      .from(project)
      .where(eq(project.id, job.projectId));
    await db.update(team).set({ teamCycles: true }).where(eq(team.id, owner!.teamId));
    await insertDiscoveredIds(job.id, 'cycle', ['sprint-1']);
    const reader = readerForIssues([]);
    reader.listCycles = async () => [
      { sourceId: 'sprint-1', name: 'Sprint 1', startDate: '2026-01-01', endDate: '2026-01-14' },
    ];
    const jobLog = new ImportLogBuffer();

    await runCreate(job, reader, jobLog);

    expect(jobLog.drain()).toEqual([
      {
        level: 'warn',
        message:
          'Cycle "Sprint 1" was left out: the team uses team cycles, and none of its current cycles has this name',
        count: 1,
        once: false,
      },
      {
        level: 'info',
        message: 'Linking issues to their parents and related issues',
        count: 1,
        once: false,
      },
    ]);
  });
});
