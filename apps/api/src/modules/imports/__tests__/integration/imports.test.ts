import { describe, it, expect, beforeEach } from 'bun:test';
import ExcelJS from 'exceljs';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { addProjectMember } from '#tests/helpers/members';
import { resetDb } from '#tests/helpers/db';
import { deleteObject } from '@repo/storage';
import { getProjectByRef } from '#modules/projects/service';
import { getChatAttachmentByPublicId } from '#modules/chat-attachments/service';
import { createMappedImport } from '../../service';

// The import flow: the file is uploaded through the chat-attachments route, an
// agent turns it into a draft by saving a column mapping (the
// prepare_issue_import tool calls createMappedImport in process), and the confirm
// route creates the issues. Needs RustFS like the attachments suite.

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  return { asOwner, owner };
}

async function uploadWorkbook(
  client: ReturnType<typeof authedApi>,
  rows: string[][],
  name = 'tasks.xlsx',
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Tasks');
  for (const row of rows) sheet.addRow(row);
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  return client.projects({ projectKey: 'MKT' })['chat-attachments'].post({
    filename: name,
    contentBase64: bytes.toString('base64'),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

async function mapImport(attachmentId: string, mapping: Record<string, string>) {
  const project = await getProjectByRef('MKT', '');
  if (!project) throw new Error('Test project was not created');
  return createMappedImport(project.id, attachmentId, mapping);
}

describe('imports', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('maps, confirms, and creates the issues; skips unmappable rows', async () => {
    const { asOwner } = await setup();
    const uploaded = await uploadWorkbook(asOwner, [
      ['Task', 'Notes', 'Deadline'],
      ['First', 'hello', '2026-09-01'],
      ['Second', '', ''],
      ['', '', ''],
      ['Bad date', '', 'not-a-date'],
    ]);
    expect(uploaded.status).toBe(201);
    const attachmentId = uploaded.data!.id;

    // Confirming an unknown draft is a plain 404.
    const missing = await asOwner.imports({ importId: crypto.randomUUID() }).confirm.post();
    expect(missing.status).toBe(404);

    const draft = await mapImport(attachmentId, {
      title: 'Task',
      description: 'Notes',
      dueDate: 'Deadline',
    });
    expect(draft.status).toBe('mapped');

    const read = await asOwner.imports({ importId: draft.id }).get();
    expect(read.data!.status).toBe('mapped');
    expect(read.data!.filename).toBe('tasks.xlsx');
    expect(read.data!.mapping).toMatchObject({ title: 'Task' });

    const confirm = await asOwner.imports({ importId: draft.id }).confirm.post();
    expect(confirm.status).toBe(200);
    expect(confirm.data!.imported).toHaveLength(2);
    expect(confirm.data!.imported[0]).toMatchObject({ key: 'MKT-1', title: 'First' });
    // The all-blank row is dropped at parse time, so three rows remain: two
    // import cleanly, the one with an unreadable date is reported as skipped
    // with its sheet row number (blank lines included in the count).
    expect(confirm.data!.skipped).toEqual([
      { row: 5, reason: { code: 'invalidDate', value: 'not-a-date' } },
    ]);

    const again = await asOwner.imports({ importId: draft.id }).confirm.post();
    expect(again.status).toBe(409);

    const done = await asOwner.imports({ importId: draft.id }).get();
    expect(done.data!.status).toBe('confirmed');

    const issues = await asOwner.projects({ projectKey: 'MKT' }).issues.get();
    const titles = issues.data!.map((i) => i.title).sort();
    expect(titles).toEqual(['First', 'Second']);
    const first = issues.data!.find((i) => i.title === 'First');
    // Treaty revives the iso() date into a Date on the client, though its type
    // still says string — hence the cast.
    expect(new Date(first!.dueDate as string).toISOString().slice(0, 10)).toBe('2026-09-01');
  });

  it('skips a row whose date is a day the calendar does not have', async () => {
    const { asOwner } = await setup();
    const uploaded = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'tasks.csv',
      contentBase64: Buffer.from(
        [
          'Task,Deadline',
          'First,2026-09-01',
          'Leap day,2028-02-29',
          'February,2026-02-30',
          'Day first,30/02/2026',
          'Month first,12/31/2026',
          'Far future,+010000-01-01',
        ].join('\n'),
      ).toString('base64'),
      contentType: 'text/csv',
    });
    expect(uploaded.status).toBe(201);
    const draft = await mapImport(uploaded.data!.id, { title: 'Task', dueDate: 'Deadline' });

    // Codes only: treaty revives a date-shaped `value` such as 2026-02-30 into a Date.
    const read = await asOwner.imports({ importId: draft.id }).get();
    expect(read.data!.preview!.rows.map((row) => row.skip?.code ?? null)).toEqual([
      null,
      null,
      'invalidDate',
      'invalidDate',
      'invalidDate',
      'invalidDate',
    ]);

    const confirm = await asOwner.imports({ importId: draft.id }).confirm.post();
    expect(confirm.status).toBe(200);
    expect(confirm.data!.imported.map((i) => i.title)).toEqual(['First', 'Leap day']);
    expect(confirm.data!.skipped.map((s) => [s.row, s.reason.code])).toEqual([
      [4, 'invalidDate'],
      [5, 'invalidDate'],
      [6, 'invalidDate'],
      [7, 'invalidDate'],
    ]);
  });

  it('keeps unresolved named CSV assignees empty in an auto-assigning column', async () => {
    const { asOwner, owner } = await setup();
    await addProjectMember(asOwner, 'MKT');
    const project = asOwner.projects({ projectKey: 'MKT' });
    const { assignees, columns } = (await project.get()).data!;
    const active = assignees.find((a) => a.userId === owner.userId)!;
    const departing = assignees.find((a) => a.userId !== owner.userId)!;
    expect(
      (
        await project
          .columns({ columnId: columns[0].id })
          .patch({ autoAssignUserId: active.userId })
      ).status,
    ).toBe(200);
    const uploaded = await project['chat-attachments'].post({
      filename: 'tasks.csv',
      contentBase64: Buffer.from(
        [
          'Task,Assignee',
          'First,' + active.email,
          'Second,' + departing.email,
          'Third,unknown@example.test',
          'Fourth,',
        ].join('\n'),
      ).toString('base64'),
      contentType: 'text/csv',
    });
    expect(uploaded.status).toBe(201);
    const draft = await mapImport(uploaded.data!.id, { title: 'Task', assignee: 'Assignee' });
    expect((await asOwner.god.users({ userId: departing.userId }).deactivate.post()).status).toBe(
      200,
    );

    const confirmed = await asOwner.imports({ importId: draft.id }).confirm.post();
    expect(confirmed.status).toBe(200);
    expect(confirmed.data!.imported.map((i) => i.title)).toEqual([
      'First',
      'Second',
      'Third',
      'Fourth',
    ]);
    expect(confirmed.data!.skipped).toEqual([]);
    expect((await asOwner.imports({ importId: draft.id }).get()).data!.status).toBe('confirmed');
    const issues = (await project.issues.get()).data!;
    expect(Object.fromEntries(issues.map((i) => [i.title, i.assigneeUserId]))).toEqual({
      First: active.userId,
      Second: null,
      Third: null,
      Fourth: active.userId,
    });
  });

  it('marks a row whose title the project already has and skips it on confirm', async () => {
    const { asOwner } = await setup();
    const uploaded = await uploadWorkbook(asOwner, [['Task'], ['First'], ['Second'], [' first ']]);
    const first = await mapImport(uploaded.data!.id, { title: 'Task' });
    expect((await asOwner.imports({ importId: first.id }).confirm.post()).status).toBe(200);

    const second = await mapImport(
      (await uploadWorkbook(asOwner, [['Task'], ['First']])).data!.id,
      {
        title: 'Task',
      },
    );
    const read = await asOwner.imports({ importId: second.id }).get();
    expect(read.data!.preview!.rows).toEqual([
      { cells: ['First'], skip: { code: 'duplicateTitle', value: 'First' } },
    ]);

    const confirm = await asOwner.imports({ importId: second.id }).confirm.post();
    expect(confirm.data!.imported).toEqual([]);
    expect(confirm.data!.skipped).toEqual([
      { row: 2, reason: { code: 'duplicateTitle', value: 'First' } },
    ]);

    const issues = await asOwner.projects({ projectKey: 'MKT' }).issues.get();
    expect(issues.data!.map((i) => i.title).sort()).toEqual(['First', 'Second']);
  });

  // The preview cannot know a WIP limit will be reached part way, so confirm reports
  // the refused rows and goes on with the rest.
  it('skips a row the issue service refuses and creates the others', async () => {
    const { asOwner } = await setup();
    const project = asOwner.projects({ projectKey: 'MKT' });
    const { columns } = (await project.get()).data!;
    const limited = await project
      .columns({ columnId: columns[0].id })
      .patch({ wipLimit: 1, wipMode: 'hard' });
    expect(limited.status).toBe(200);
    const uploaded = await uploadWorkbook(asOwner, [['Task'], ['First'], ['Second'], ['Third']]);
    const draft = await mapImport(uploaded.data!.id, { title: 'Task' });

    const confirm = await asOwner.imports({ importId: draft.id }).confirm.post();
    expect(confirm.status).toBe(200);
    expect(confirm.data!.imported.map((i) => i.title)).toEqual(['First']);
    const wip = `Column "${columns[0].name}" is at its WIP limit of 1`;
    expect(confirm.data!.skipped).toEqual([
      { row: 3, reason: { code: 'rejected', value: wip } },
      { row: 4, reason: { code: 'rejected', value: wip } },
    ]);
    expect((await asOwner.imports({ importId: draft.id }).get()).data!.status).toBe('confirmed');
  });

  // Nothing was created, so the draft can still be confirmed once the file is back, or
  // canceled.
  it('leaves the draft open when confirm cannot read the file', async () => {
    const { asOwner } = await setup();
    const uploaded = await uploadWorkbook(asOwner, [['Task'], ['Only']]);
    const draft = await mapImport(uploaded.data!.id, { title: 'Task' });
    await deleteObject((await getChatAttachmentByPublicId(uploaded.data!.id))!.s3Key);

    const confirm = await asOwner.imports({ importId: draft.id }).confirm.post();
    expect(confirm.status).toBe(404);
    expect((await asOwner.imports({ importId: draft.id }).get()).data!.status).toBe('mapped');
    expect((await asOwner.imports({ importId: draft.id }).cancel.post()).status).toBe(204);
  });

  it('refuses a mapping that names a column the file does not have', async () => {
    const { asOwner } = await setup();
    const uploaded = await uploadWorkbook(asOwner, [['Task'], ['Only']]);
    // Settled before the assertion: Bun's `rejects` on a pending promise waits in a
    // nested event loop, where reading the workbook takes seconds and trips the timeout.
    const error = await mapImport(uploaded.data!.id, { title: 'Nope' }).catch((e: unknown) => e);
    expect((error as Error).message).toContain('not in the file');
  });

  it('refuses to map a file that does not parse into a table', async () => {
    const { asOwner } = await setup();
    const uploaded = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'server.log',
      contentBase64: Buffer.from('line one\nline two').toString('base64'),
      contentType: 'text/plain',
    });
    expect(uploaded.status).toBe(201);
    await expect(mapImport(uploaded.data!.id, { title: 'Task' })).rejects.toThrow('Unsupported');
  });

  it('refuses to map an attachment of another project', async () => {
    const { asOwner } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Ops' });
    const uploaded = await uploadWorkbook(asOwner, [['Task'], ['Only']]);
    const ops = await getProjectByRef('OPS', '');
    if (!ops) throw new Error('Test project was not created');
    await expect(createMappedImport(ops.id, uploaded.data!.id, { title: 'Task' })).rejects.toThrow(
      'Attachment not found',
    );
  });

  it('cancels a draft and refuses to confirm it afterwards', async () => {
    const { asOwner } = await setup();
    const uploaded = await uploadWorkbook(asOwner, [['Task'], ['Only']]);
    const draft = await mapImport(uploaded.data!.id, { title: 'Task' });
    const canceled = await asOwner.imports({ importId: draft.id }).cancel.post();
    expect(canceled.status).toBe(204);
    const confirm = await asOwner.imports({ importId: draft.id }).confirm.post();
    expect(confirm.status).toBe(409);
    const read = await asOwner.imports({ importId: draft.id }).get();
    expect(read.data!.status).toBe('canceled');
  });

  it('hides drafts of other projects', async () => {
    const { asOwner } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Ops' });
    const uploaded = await uploadWorkbook(asOwner, [['Task']]);
    const draft = await mapImport(uploaded.data!.id, { title: 'Task' });
    const wrong = await authedApi((await signUpTestUser()).cookie)
      .imports({ importId: draft.id })
      .get();
    expect(wrong.status).toBe(403);
  });
});
