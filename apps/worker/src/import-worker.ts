import { appendImportJobLog, getStorageSettings, mimeAllowed, MB } from '@repo/db';
import { startPollLoop, type WorkerHandle } from './poll-loop';
import { MAX_ATTEMPTS, tickErrorOutcome } from './import-retry';
import { ImportLogBuffer, describeCounts } from './import-log';
import {
  importSourceNames,
  readerForJob,
  sourceKeepsNumbersForJob,
  sourceProjectKeyForJob,
  type CommonImportConfig,
} from './import-sources';
import type { ImportLog, SourceReader } from './reader';
import type {
  CanonicalAttachment,
  CanonicalChecklist,
  CanonicalComment,
  CanonicalIssue,
  CanonicalWorklog,
} from './canonical';
import { endBeforeNextStarts } from './cycle-overlap';
import { resolveAttachmentLinks } from './inline-attachments';
import { extractCrossReferences, applyCrossReferenceReplacements } from './cross-reference';
import { downloadAttachment } from './attachment-download';
import {
  claimDueImportJobs,
  decryptImportCredential,
  saveImportJobCursor,
  saveImportJobSourceProject,
  decideKeepSourceNumbers,
  reserveSourceNumbers,
  completeImportJob,
  failImportJob,
  retryImportJobLater,
  insertDiscoveredIds,
  upsertImportRecord,
  findImportRecord,
  importedIssueReference,
  listImportRecords,
  listUncreatedImportRecords,
  listCreatedImportRecords,
  firstProjectColumnId,
  importStateColumns,
  getIssueTexts,
  updateImportText,
  saveImportRewrites,
  createLocalStateAndRecord,
  createLocalLabel,
  createLocalCycleAndRecord,
  createLocalIssueAndRecord,
  setIssueLabels,
  addIssueWatchers,
  createLocalCustomFieldAndRecord,
  setIssueCustomFieldValue,
  createLocalChecklistAndRecord,
  setIssueParentIfUnset,
  createLocalComment,
  createIssueLink,
  findProjectMemberUserId,
  createLocalAttachmentAndRecord,
  createLocalIssueTypeAndRecord,
  createLocalInitiativeAndRecord,
  createLocalWorklogAndRecord,
  turnOnProjectTracking,
  importedAttachmentPaths,
  importRecordCounts,
  getInitiativeDescription,
  AttachmentRejectedError,
  type AttachmentOwner,
  type ClaimedImportJob,
  type ImportEntityType,
  type ImportText,
  type NewLocalAttachment,
} from './import-store';

// The poll loop that drives a source import through its phases: discover ->
// create -> link -> rewrite -> attachments -> done. Follows the same claim-a-lease,
// bounded-chunk-per-tick shape as worker.ts and agent-worker.ts. Each tick
// claims at most one due import_job and advances it by one bounded unit of
// work, then reschedules — a large import interleaves across many ticks
// rather than running to completion in one.
export function startImportWorker(): WorkerHandle {
  return startPollLoop('import-worker', tick, (jobs) => jobs.imports.pollIntervalMs);
}

// How many issues Create/Link process per tick. Each issue costs several
// additional Plane requests (comments, attachments, relations) against a
// ~60 requests/minute budget, so this stays well under the discover page size.
const ISSUES_PER_TICK = 15;

async function tick(): Promise<void> {
  const [job] = await claimDueImportJobs(importSourceNames());
  if (!job) return;
  const log = new ImportLogBuffer();
  try {
    const reader = readerForJob(job, decryptImportCredential(job), log);
    switch (job.phase) {
      case 'discover':
        await runDiscover(job, reader, log);
        break;
      case 'create':
        await runCreate(job, reader, log);
        break;
      case 'link':
        await runLink(job, reader, log);
        break;
      case 'rewrite':
        await runRewrite(job, log);
        break;
      case 'attachments':
        await runAttachments(job, reader, log);
        break;
      default:
        await finishImportJob(job, log);
    }
  } catch (error) {
    await handleTickError(job, error, log);
  } finally {
    await writeLog(job.id, log);
  }
}

// The log is for the people who run the import: a write that fails does not stop it.
async function writeLog(jobId: number, log: ImportLogBuffer): Promise<void> {
  try {
    await appendImportJobLog(jobId, log.drain());
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    // The reason may quote the source's text, whose line break would start a forged line in
    // the worker's output. CodeQL takes this exact replace as the sanitizer of a log line.
    console.error(`[import ${jobId}] log not written: ${reason}`.replace(/\n|\r/g, ''));
  }
}

async function handleTickError(
  job: ClaimedImportJob,
  error: unknown,
  log: ImportLog,
): Promise<void> {
  const outcome = tickErrorOutcome(error, job.attempts);
  if (outcome.action === 'fail') {
    if (await failImportJob(job, outcome.lastError)) {
      log.error(`Stopped after ${MAX_ATTEMPTS} failed tries in a row: ${outcome.lastError}`);
    }
    return;
  }
  const retried = await retryImportJobLater(
    job.id,
    outcome.delayMs,
    outcome.lastError,
    outcome.countsAsAttempt,
  );
  if (!retried) return;
  if (outcome.countsAsAttempt) log.warn(`A step failed and is tried again: ${outcome.lastError}`);
  else log.info("The source's rate limit was reached; the import waits and goes on.");
}

const PHASE_LINES: Record<string, string> = {
  create: 'Creating the issues, with their comments, checklists and time entries',
  link: 'Linking issues to their parents and related issues',
  rewrite: "Replacing the source's issue keys in texts with this project's",
  attachments: 'Copying files',
};

async function startPhase(job: ClaimedImportJob, phase: string, log: ImportLog): Promise<void> {
  if (!(await saveImportJobCursor(job, {}, phase))) return;
  const line = PHASE_LINES[phase];
  if (line) log.info(line);
}

// What the job created, by kind, in the order the card lists them.
const SUMMARY_ORDER: ImportEntityType[] = [
  'issue',
  'comment',
  'label',
  'state',
  'cycle',
  'attachment',
  'checklist',
  'custom_field',
  'issue_type',
  'initiative',
  'worklog',
];

async function finishImportJob(job: ClaimedImportJob, log: ImportLog): Promise<void> {
  const counts = new Map(
    (await importRecordCounts(job.id)).map((row) => [row.entityType, row.created]),
  );
  const created = SUMMARY_ORDER.flatMap((type): [ImportEntityType, number][] => {
    const n = counts.get(type) ?? 0;
    return n > 0 ? [[type, n]] : [];
  });
  if (!(await completeImportJob(job.id))) return;
  log.info(created.length ? `Done: created ${describeCounts(created)}` : 'Done: nothing to create');
}

// --- Discover: snapshot every source id up front, writing import_record rows
// with no local mapping yet. Plane's own pagination cursor is not a safe
// resumability anchor across a job that can span many ticks (see "Pagination"
// in docs/dev/plane-import-source-notes.md) — Create resumes from this
// snapshot instead, keyed on import_record's own id.

interface DiscoverCursor {
  subphase: 'meta' | 'issues';
  planeCursor: string | null;
}

export async function runDiscover(
  job: ClaimedImportJob,
  reader: SourceReader,
  log: ImportLog,
): Promise<void> {
  const cursor = job.cursor as Partial<DiscoverCursor>;
  if (cursor.subphase !== 'issues') {
    await decideKeepSourceNumbers(job.id, job.projectId, sourceKeepsNumbersForJob(job));
    const source = await reader.describeSource();
    log.info(`Reading ${source.name}`);
    await saveImportJobSourceProject(job.id, source);
    const [states, labels, cycles, customFields, issueTypes, initiatives] = await Promise.all([
      reader.listStates(),
      reader.listLabels(),
      reader.listCycles(),
      reader.listCustomFields(),
      reader.listIssueTypes?.() ?? [],
      reader.listInitiatives?.() ?? [],
    ]);
    await insertDiscoveredIds(
      job.id,
      'state',
      states.map((s) => s.sourceId),
    );
    await insertDiscoveredIds(
      job.id,
      'label',
      labels.map((l) => l.sourceId),
    );
    await insertDiscoveredIds(
      job.id,
      'cycle',
      cycles.map((c) => c.sourceId),
    );
    await insertDiscoveredIds(
      job.id,
      'custom_field',
      customFields.map((f) => f.sourceId),
    );
    await insertDiscoveredIds(
      job.id,
      'issue_type',
      issueTypes.map((t) => t.sourceId),
    );
    await insertDiscoveredIds(
      job.id,
      'initiative',
      initiatives.map((i) => i.sourceId),
    );
    const found: [ImportEntityType, number][] = [
      ['state', states.length],
      ['label', labels.length],
      ['cycle', cycles.length],
      ['custom_field', customFields.length],
    ];
    if (issueTypes.length) found.push(['issue_type', issueTypes.length]);
    if (initiatives.length) found.push(['initiative', initiatives.length]);
    log.info(`Found ${describeCounts(found)}`);
    const next: DiscoverCursor = { subphase: 'issues', planeCursor: null };
    await saveImportJobCursor(job, next);
    return;
  }

  const page = await reader.listIssues(cursor.planeCursor ?? null);
  if (jobKeepsSourceNumbers(job) && page.items.length > 0) {
    await reserveSourceNumbers(job.projectId, Math.max(...page.items.map((i) => i.sequenceId)));
  }
  await insertDiscoveredIds(
    job.id,
    'issue',
    page.items.map((i) => i.sourceId),
  );
  if (page.cursor === null) {
    const issues = (await importRecordCounts(job.id)).find((row) => row.entityType === 'issue');
    log.info(`Found ${describeCounts([['issue', issues?.discovered ?? 0]])}`);
    await startPhase(job, 'create', log);
    return;
  }
  const next: DiscoverCursor = { subphase: 'issues', planeCursor: page.cursor };
  await saveImportJobCursor(job, next);
}

function jobKeepsSourceNumbers(job: ClaimedImportJob): boolean {
  return (job.config as CommonImportConfig).keepSourceNumbers === true;
}

// --- Create: resolve the records issues refer to, then import one chunk of issues
// with their comments and attachment metadata. A later phase downloads the files.

interface RecordCursor {
  lastRecordId: number;
}

export async function runCreate(
  job: ClaimedImportJob,
  reader: SourceReader,
  log: ImportLog,
): Promise<void> {
  const cursor = job.cursor as Partial<RecordCursor>;
  await materializeStates(job, reader);
  await materializeLabels(job, reader);
  // On the first tick only: under team cycles a cycle that matches no team cycle stays
  // uncreated, and every later tick would ask the source for all cycles again.
  if (cursor.lastRecordId == null) await materializeCycles(job, reader, log);
  await materializeCustomFields(job, reader);
  await materializeIssueTypes(job, reader);
  await materializeInitiatives(job, reader);

  const afterId = cursor.lastRecordId ?? 0;
  const pending = await listImportRecords(job.id, 'issue', afterId, ISSUES_PER_TICK);
  if (pending.length === 0) {
    await startPhase(job, 'link', log);
    return;
  }
  for (const record of pending) {
    await createOneIssue(job, reader, record.sourceId, log);
  }
  const next: RecordCursor = { lastRecordId: pending[pending.length - 1]!.id };
  await saveImportJobCursor(job, next);
}

// stateOverrides (Plane state id -> itsaplan category) comes from the mapping review
// step at job creation; only newly-created columns are affected, never a dedup-matched
// existing one - createLocalStateAndRecord already never touches an existing match's
// stateType.
async function materializeStates(job: ClaimedImportJob, reader: SourceReader): Promise<void> {
  const pending = await uncreatedRecords(job.id, 'state');
  if (pending.length === 0) return;
  const overrides = (job.config as CommonImportConfig).stateOverrides ?? {};
  const states = new Map((await reader.listStates()).map((s) => [s.sourceId, s]));
  for (const record of pending) {
    const state = states.get(record.sourceId);
    if (!state) continue;
    const category = overrides[record.sourceId] ?? state.category;
    await createLocalStateAndRecord(job.id, record.sourceId, job.projectId, {
      ...state,
      category,
    });
  }
}

async function materializeLabels(job: ClaimedImportJob, reader: SourceReader): Promise<void> {
  const pending = await uncreatedRecords(job.id, 'label');
  if (pending.length === 0) return;
  const labels = new Map((await reader.listLabels()).map((l) => [l.sourceId, l]));
  for (const record of pending) {
    const label = labels.get(record.sourceId);
    if (!label) continue;
    const localId = await createLocalLabel(job.projectId, label);
    await upsertImportRecord(job.id, 'label', record.sourceId, 'label', localId);
  }
}

async function materializeCycles(
  job: ClaimedImportJob,
  reader: SourceReader,
  log: ImportLog,
): Promise<void> {
  const pending = new Set((await uncreatedRecords(job.id, 'cycle')).map((r) => r.sourceId));
  if (pending.size === 0) return;
  for (const cycle of endBeforeNextStarts(await reader.listCycles())) {
    if (!pending.has(cycle.sourceId)) continue;
    const created = await createLocalCycleAndRecord(job.id, cycle.sourceId, job.projectId, cycle);
    if (created == null) {
      log.warn(
        `Cycle "${cycle.name}" was left out: the team uses team cycles, and none of its current cycles has this name`,
      );
    } else if (created.parallelTo != null) {
      log.warn(
        `Cycle "${cycle.name}" runs at the same time as "${created.parallelTo}", and a project has one cycle at a time, so its issues go to "${created.parallelTo}"`,
      );
    }
  }
}

async function materializeCustomFields(job: ClaimedImportJob, reader: SourceReader): Promise<void> {
  const pending = await uncreatedRecords(job.id, 'custom_field');
  if (pending.length === 0) return;
  const fields = new Map((await reader.listCustomFields()).map((f) => [f.sourceId, f]));
  for (const record of pending) {
    const field = fields.get(record.sourceId);
    if (!field) continue;
    await createLocalCustomFieldAndRecord(job.id, record.sourceId, job.projectId, field);
  }
}

// Every record of the type not created yet, page after page: an issue that names one
// is created after these, and never looks for it again.
async function uncreatedRecords(jobId: number, entityType: ImportEntityType) {
  const all = [];
  for (let afterId = 0; ;) {
    const page = await listUncreatedImportRecords(jobId, entityType, afterId, 1000);
    if (page.length === 0) return all;
    all.push(...page);
    afterId = page[page.length - 1]!.id;
  }
}

async function materializeIssueTypes(job: ClaimedImportJob, reader: SourceReader): Promise<void> {
  const pending = await uncreatedRecords(job.id, 'issue_type');
  if (pending.length === 0 || !reader.listIssueTypes) return;
  const types = new Map((await reader.listIssueTypes()).map((t) => [t.sourceId, t]));
  for (const record of pending) {
    const type = types.get(record.sourceId);
    if (!type) continue;
    await createLocalIssueTypeAndRecord(job.id, record.sourceId, job.projectId, type);
  }
}

// After the labels: an initiative carries some of them.
async function materializeInitiatives(job: ClaimedImportJob, reader: SourceReader): Promise<void> {
  const pending = await uncreatedRecords(job.id, 'initiative');
  if (pending.length === 0 || !reader.listInitiatives) return;
  const initiatives = new Map((await reader.listInitiatives()).map((i) => [i.sourceId, i]));
  for (const record of pending) {
    const item = initiatives.get(record.sourceId);
    if (!item) continue;
    const ownerUserId = item.ownerEmail
      ? await findProjectMemberUserId(job.projectId, item.ownerEmail)
      : null;
    await createLocalInitiativeAndRecord(job.id, item, {
      projectId: job.projectId,
      ownerUserId,
      labelIds: await localLabelIds(job.id, item.labelSourceIds),
    });
  }
}

async function localLabelIds(jobId: number, sourceIds: string[]): Promise<number[]> {
  const ids: number[] = [];
  for (const sourceId of sourceIds) {
    const record = await findImportRecord(jobId, 'label', sourceId);
    if (record?.localId != null) ids.push(record.localId);
  }
  return ids;
}

// Minutes above this do not fit their column, and points near the end of the double range
// would overflow the sum a cycle shows.
const MAX_AMOUNT = 2_147_483_647;

// A negative count is not an estimate an issue can hold, and minutes are whole.
function points(value: number | null | undefined): number | null {
  return value != null && value >= 0 && value <= MAX_AMOUNT ? value : null;
}

function minutes(value: number | null | undefined): number | null {
  const amount = points(value);
  return amount == null ? null : Math.round(amount);
}

async function createOneIssue(
  job: ClaimedImportJob,
  reader: SourceReader,
  sourceId: string,
  log: ImportLog,
): Promise<void> {
  const canonical = await reader.getIssue(sourceId);
  const existing = await findImportRecord(job.id, 'issue', sourceId);
  // Trashed after Discover listed it. One this job already created is completed.
  if (canonical.trashed && existing?.localId == null) {
    log.warn('An issue was left out: it was moved to the trash in the source during the import');
    return;
  }
  // Fetch source data before writing local rows; a failed read leaves no partial writes.
  const comments = await reader.listIssueComments(sourceId);
  const attachments = await reader.listIssueAttachments(sourceId);
  const checklists = await reader.listIssueChecklists(sourceId);
  const worklogs = (await reader.listIssueWorklogs?.(sourceId)) ?? [];

  let localId = existing?.localId;
  if (localId == null) {
    const statusHistory = (await reader.listIssueStatusHistory?.(sourceId)) ?? [];
    const columns = await importStateColumns(job, [
      canonical.stateSourceId,
      ...statusHistory.map((s) => s.stateSourceId),
    ]);
    const mapped = columns.get(canonical.stateSourceId);
    const columnId = mapped ?? (await firstProjectColumnId(job.projectId));
    if (columnId == null)
      throw new Error(`project ${job.projectId} has no workflow column to import into`);
    if (mapped == null)
      log.warn(
        'An issue was placed in the first project column because its source state has no matching column',
      );

    const cycleRecord = canonical.cycleSourceId
      ? await findImportRecord(job.id, 'cycle', canonical.cycleSourceId)
      : null;
    const parentRecord = canonical.parentSourceId
      ? await findImportRecord(job.id, 'issue', canonical.parentSourceId)
      : null;
    const assigneeUserId = canonical.assigneeEmail
      ? await findProjectMemberUserId(job.projectId, canonical.assigneeEmail)
      : null;
    const typeRecord = canonical.typeSourceId
      ? await findImportRecord(job.id, 'issue_type', canonical.typeSourceId)
      : null;
    const initiativeRecord = canonical.initiativeSourceId
      ? await findImportRecord(job.id, 'initiative', canonical.initiativeSourceId)
      : null;

    const history = statusHistory.map((stretch) => ({
      columnId: columns.get(stretch.stateSourceId) ?? null,
      enteredAt: stretch.enteredAt,
    }));
    if (history.slice(0, -1).some((stretch) => stretch.columnId === null))
      log.warn('An issue kept its status dates without a matching column for part of its history');

    localId = await createLocalIssueAndRecord(job.id, sourceId, String(canonical.sequenceId), {
      projectId: job.projectId,
      columnId,
      typeId: typeRecord?.localId ?? null,
      initiativeId: initiativeRecord?.localId ?? null,
      cycleId: cycleRecord?.localId ?? null,
      parentId: parentRecord?.localId ?? null,
      assigneeUserId,
      title: canonical.title,
      description: canonical.descriptionMarkdown,
      priority: canonical.priority,
      startDate: canonical.startDate,
      dueDate: canonical.dueDate,
      estimatePoints: points(canonical.estimatePoints),
      estimateMinutes: minutes(canonical.estimateMinutes),
      createdAt: canonical.createdAt,
      updatedAt: canonical.updatedAt,
      archivedAt: canonical.archivedAt,
      sequenceNumber: jobKeepsSourceNumbers(job) ? canonical.sequenceId : null,
      statusHistory: history,
    });
  }
  const labelIds = await localLabelIds(job.id, canonical.labelSourceIds);
  if (labelIds.length) await setIssueLabels(localId, labelIds);

  await addWatchers(job, localId, canonical.watcherEmails);
  await setCustomFieldValues(job, localId, canonical.customFields);
  await createChecklists(job, localId, checklists);
  await createComments(job, localId, comments, log);
  const logged = await createWorklogs(job, localId, worklogs, log);
  await turnOnProjectTracking(job.projectId, {
    points: points(canonical.estimatePoints) != null,
    time: minutes(canonical.estimateMinutes) != null,
    logging: logged,
  });

  if (attachments.length) {
    await insertDiscoveredIds(
      job.id,
      'attachment',
      attachments.map((a) => a.sourceId),
    );
  }
}

async function addWatchers(
  job: ClaimedImportJob,
  issueLocalId: number,
  emails: string[],
): Promise<void> {
  const userIds: string[] = [];
  for (const email of emails) {
    const userId = await findProjectMemberUserId(job.projectId, email);
    if (userId) userIds.push(userId);
  }
  await addIssueWatchers(issueLocalId, userIds);
}

async function setCustomFieldValues(
  job: ClaimedImportJob,
  issueLocalId: number,
  values: CanonicalIssue['customFields'],
): Promise<void> {
  for (const { fieldSourceId, value } of values) {
    if (value === null || value === '') continue;
    const record = await findImportRecord(job.id, 'custom_field', fieldSourceId);
    if (record?.localId == null) continue;
    await setIssueCustomFieldValue(issueLocalId, record.localId, value);
  }
}

async function createChecklists(
  job: ClaimedImportJob,
  issueLocalId: number,
  checklists: CanonicalChecklist[],
): Promise<void> {
  for (const checklist of checklists) {
    if ((await findImportRecord(job.id, 'checklist', checklist.sourceId))?.localId != null)
      continue;
    await createLocalChecklistAndRecord(job.id, issueLocalId, checklist);
  }
}

// An entry whose author matched no project member is left out: it would count
// toward nobody's time. True when the issue has at least one entry.
async function createWorklogs(
  job: ClaimedImportJob,
  issueLocalId: number,
  worklogs: CanonicalWorklog[],
  log: ImportLog,
): Promise<boolean> {
  let logged = false;
  for (const worklog of worklogs) {
    if (worklog.minutes < 1 || worklog.minutes > MAX_AMOUNT) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(worklog.spentOn)) continue;
    if ((await findImportRecord(job.id, 'worklog', worklog.sourceId))?.localId != null) {
      logged = true;
      continue;
    }
    const userId = worklog.authorEmail
      ? await findProjectMemberUserId(job.projectId, worklog.authorEmail)
      : null;
    if (!userId) {
      log.warn('A time entry was left out: its author is not a member of this project');
      continue;
    }
    await createLocalWorklogAndRecord(job.id, issueLocalId, userId, {
      ...worklog,
      minutes: Math.round(worklog.minutes),
    });
    logged = true;
  }
  return logged;
}

// Comments are recorded in import_record too (entity type 'comment'), so a
// crashed-and-retried tick does not insert the same comment twice — issue_
// activity carries no unique constraint of its own to fall back on.
// Processed in the order Plane returned them, which is assumed chronological,
// so a reply's parent is created before the reply itself.
async function createComments(
  job: ClaimedImportJob,
  issueLocalId: number,
  comments: CanonicalComment[],
  log: ImportLog,
): Promise<void> {
  const unmatchedUserPolicy = (job.config as CommonImportConfig).unmatchedUserPolicy;
  const localIdBySourceId = new Map<string, number>();
  for (const comment of comments) {
    const existing = await findImportRecord(job.id, 'comment', comment.sourceId);
    if (existing?.localId != null) {
      localIdBySourceId.set(comment.sourceId, existing.localId);
      continue;
    }
    const authorUserId = comment.authorEmail
      ? await findProjectMemberUserId(job.projectId, comment.authorEmail)
      : null;
    // 'skip' drops a comment whose author matched no project member, rather than
    // creating it unattributed. A comment with no authorEmail at all (Plane gave no
    // address to match) is unaffected - there was never a member to match against.
    if (comment.authorEmail && !authorUserId && unmatchedUserPolicy === 'skip') {
      log.info(
        'A comment was left out: its author is not a member of this project, and the job skips such comments',
      );
      continue;
    }
    const replyToId = comment.replyToSourceId
      ? (localIdBySourceId.get(comment.replyToSourceId) ?? null)
      : null;
    const localId = await createLocalComment(
      job.id,
      issueLocalId,
      authorUserId,
      comment.authorName,
      comment.bodyMarkdown,
      new Date(comment.createdAt),
      replyToId,
      comment.internal,
    );
    await upsertImportRecord(job.id, 'comment', comment.sourceId, 'comment', localId);
    localIdBySourceId.set(comment.sourceId, localId);
  }
}

// --- Link: for each created issue, fetch its relations and create the ones
// with a destination in itsaplan's issue_link.kind (see "Relations vs.
// dependencies" in the notes file). Also gives every issue's parent link a
// second chance to resolve: Create only knew what import_record held at the
// moment it ran, so a sub-issue processed before its parent existed was left
// with no parent — by Link, Create has processed every issue in the job.

export async function runLink(
  job: ClaimedImportJob,
  reader: SourceReader,
  log: ImportLog,
): Promise<void> {
  const cursor = job.cursor as Partial<RecordCursor>;
  const afterId = cursor.lastRecordId ?? 0;
  const pending = await listCreatedImportRecords(job.id, 'issue', afterId, ISSUES_PER_TICK);
  if (pending.length === 0) {
    await startPhase(job, 'rewrite', log);
    return;
  }
  for (const record of pending) {
    const canonical = await reader.getIssue(record.sourceId);
    if (canonical.parentSourceId) {
      const parentRecord = await findImportRecord(job.id, 'issue', canonical.parentSourceId);
      if (parentRecord?.localId != null) {
        const problem = await setIssueParentIfUnset(
          job.projectId,
          record.localId,
          parentRecord.localId,
        );
        if (problem === 'missing')
          log.warn('A parent link was skipped because an issue is no longer in this project');
        else if (problem)
          log.warn(
            'A parent link was skipped because it would create a cycle or exceed the depth limit',
          );
      }
    }
    const relations = await reader.listIssueRelations(record.sourceId);
    for (const relation of relations) {
      const sourceRecord = await findImportRecord(job.id, 'issue', relation.sourceIssueSourceId);
      const targetRecord = await findImportRecord(job.id, 'issue', relation.targetIssueSourceId);
      if (sourceRecord?.localId == null || targetRecord?.localId == null) continue;
      if (
        !(await createIssueLink(
          job.projectId,
          sourceRecord.localId,
          targetRecord.localId,
          relation.kind,
        ))
      )
        log.warn('A relation was skipped because it needs two different issues in this project');
    }
  }
  const next: RecordCursor = { lastRecordId: pending[pending.length - 1]!.id };
  await saveImportJobCursor(job, next);
}

// --- Rewrite: a description or comment that mentions the source's own issue
// number ("ROOMS-524") still says that after Create — this phase resolves any
// such mention that lands inside the imported set and rewrites it to this
// project's own identifier. Purely local: everything it needs was captured
// during Create/Link, so it makes no further Plane requests.

// A mention of the issue whose own text this is stays as written: it is how a
// source records the issue's own identifier ("Imported from Linear: ATO-505").
async function rewriteCrossReferences(
  job: ClaimedImportJob,
  sourceProjectKey: string,
  issueLocalId: number | null,
  text: string,
): Promise<string> {
  const references = extractCrossReferences(text, sourceProjectKey);
  if (references.length === 0) return text;

  const replacements = new Map<string, string>();
  for (const { reference, sequenceId } of references) {
    const target = await importedIssueReference(job, sequenceId);
    if (target?.number == null || target.id === issueLocalId) continue;
    replacements.set(reference, `${target.key}-${target.number}`);
  }
  return applyCrossReferenceReplacements(text, sourceProjectKey, replacements);
}

// The issues first, then the initiatives, each keyed on import_record's own id.
interface OwnerCursor extends RecordCursor {
  owner?: 'initiative';
}

export async function runRewrite(job: ClaimedImportJob, log: ImportLog): Promise<void> {
  const cursor = job.cursor as Partial<OwnerCursor>;
  if (cursor.owner === 'initiative') {
    await rewriteInitiatives(job, cursor.lastRecordId ?? 0, log);
    return;
  }
  const afterId = cursor.lastRecordId ?? 0;
  const pending = await listCreatedImportRecords(job.id, 'issue', afterId, ISSUES_PER_TICK);
  if (pending.length === 0) {
    const next: OwnerCursor = { owner: 'initiative', lastRecordId: 0 };
    await saveImportJobCursor(job, next);
    return;
  }

  const edits: ImportText[] = [];
  // A job created before this phase existed has no source project key — its
  // text is left exactly as Create wrote it.
  const sourceProjectKey = sourceProjectKeyForJob(job);
  if (sourceProjectKey) {
    for (const record of pending) {
      for (const piece of await getIssueTexts(job.id, record.localId)) {
        const next = await rewriteCrossReferences(
          job,
          sourceProjectKey,
          record.localId,
          piece.text,
        );
        if (next !== piece.text) edits.push({ ...piece, previous: piece.text, text: next });
      }
    }
  }

  const next: RecordCursor = { lastRecordId: pending[pending.length - 1]!.id };
  await saveImportRewrites(job, next, edits);
}

async function rewriteInitiatives(
  job: ClaimedImportJob,
  afterId: number,
  log: ImportLog,
): Promise<void> {
  const pending = await listCreatedImportRecords(job.id, 'initiative', afterId, ISSUES_PER_TICK);
  const sourceProjectKey = sourceProjectKeyForJob(job);
  if (pending.length === 0 || !sourceProjectKey) {
    await startPhase(job, 'attachments', log);
    return;
  }
  const edits: ImportText[] = [];
  for (const record of pending) {
    const description = await getInitiativeDescription(record.localId);
    const next = await rewriteCrossReferences(job, sourceProjectKey, null, description);
    if (next !== description)
      edits.push({ kind: 'initiative', id: record.localId, previous: description, text: next });
  }
  const next: OwnerCursor = { owner: 'initiative', lastRecordId: pending[pending.length - 1]!.id };
  await saveImportRewrites(job, next, edits);
}

// --- Attachments: metadata (filename, content type, size) was already listed
// per-issue during Create, but never the bytes — those need a fresh
// resolve-then-fetch of the two-hop, hour-lived S3 redirect right before each
// download (see "Attachments" in the notes file), so this phase re-lists each
// issue's attachments rather than reusing anything captured earlier.

export async function runAttachments(
  job: ClaimedImportJob,
  reader: SourceReader,
  log: ImportLog,
): Promise<void> {
  const cursor = job.cursor as Partial<OwnerCursor>;
  const owner = cursor.owner === 'initiative' ? 'initiative' : 'issue';
  const afterId = cursor.lastRecordId ?? 0;
  const pending = await listCreatedImportRecords(job.id, owner, afterId, ISSUES_PER_TICK);
  if (pending.length === 0) {
    if (owner === 'issue') {
      const next: OwnerCursor = { owner: 'initiative', lastRecordId: 0 };
      await saveImportJobCursor(job, next);
      return;
    }
    await finishImportJob(job, log);
    return;
  }
  for (const record of pending) {
    if (owner === 'issue') {
      const attachments = await reader.listIssueAttachments(record.sourceId);
      await storeAttachments(
        job,
        reader,
        record.sourceId,
        { issueId: record.localId },
        attachments,
        log,
      );
      await pointIssueTextAtFiles(job.id, record.localId);
    } else {
      const attachments = (await reader.listInitiativeAttachments?.(record.sourceId)) ?? [];
      await storeAttachments(
        job,
        reader,
        record.sourceId,
        { initiativeId: record.localId },
        attachments,
        log,
      );
      await pointInitiativeTextAtFiles(job.id, record.localId);
    }
  }
  const next: OwnerCursor = {
    ...(owner === 'initiative' ? { owner } : {}),
    lastRecordId: pending[pending.length - 1]!.id,
  };
  await saveImportJobCursor(job, next);
}

async function storeAttachments(
  job: ClaimedImportJob,
  reader: SourceReader,
  ownerSourceId: string,
  owner: AttachmentOwner,
  attachments: CanonicalAttachment[],
  log: ImportLog,
): Promise<void> {
  const limits = await getStorageSettings();
  for (const attachment of attachments) {
    if ((await findImportRecord(job.id, 'attachment', attachment.sourceId))?.localId != null) {
      continue;
    }
    try {
      // The source's own advertised size/type skip an obviously-too-large or
      // disallowed file before spending a download on it; the authoritative
      // check is still the real downloaded byte count, in
      // createLocalAttachmentAndRecord.
      if (attachment.sizeBytes > limits.maxAttachmentMb * MB) {
        throw new AttachmentRejectedError(
          `"${attachment.filename}" is ${Math.ceil(attachment.sizeBytes / MB)} MB, over the ${limits.maxAttachmentMb} MB limit`,
        );
      }
      if (!mimeAllowed(attachment.contentType, limits.attachmentMimeTypes)) {
        throw new AttachmentRejectedError(
          `"${attachment.filename}" is type "${attachment.contentType}", not accepted on this instance`,
        );
      }
      const download = await reader.resolveAttachmentDownload(ownerSourceId, attachment.sourceId);
      const bytes = await downloadAttachment(download, limits.maxAttachmentMb * MB);
      const input: NewLocalAttachment = {
        projectId: job.projectId,
        ...owner,
        filename: attachment.filename,
        contentType: attachment.contentType,
        bytes,
        internal: attachment.internal,
      };
      await createLocalAttachmentAndRecord(job.id, attachment.sourceId, input);
    } catch (error) {
      if (!(error instanceof AttachmentRejectedError)) throw error;
      // Some reasons name the file, others (a failed download) do not.
      const named = error.message.includes(`"${attachment.filename}"`);
      log.warn(
        named
          ? `File left out: ${error.message}`
          : `File "${attachment.filename}" left out: ${error.message}`,
      );
    }
  }
}

// Once an owner's files are stored, its text points at them; a file that was not
// stored leaves its link text.
async function pointIssueTextAtFiles(jobId: number, issueId: number): Promise<void> {
  const paths = await importedAttachmentPaths(jobId, { issueId });
  for (const piece of await getIssueTexts(jobId, issueId)) {
    const next = resolveAttachmentLinks(piece.text, (id) => paths.get(id));
    if (next !== piece.text) await updateImportText({ ...piece, previous: piece.text, text: next });
  }
}

async function pointInitiativeTextAtFiles(jobId: number, initiativeId: number): Promise<void> {
  const paths = await importedAttachmentPaths(jobId, { initiativeId });
  const description = await getInitiativeDescription(initiativeId);
  const next = resolveAttachmentLinks(description, (id) => paths.get(id));
  if (next !== description)
    await updateImportText({
      kind: 'initiative',
      id: initiativeId,
      previous: description,
      text: next,
    });
}
