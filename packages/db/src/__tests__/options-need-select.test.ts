import { expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { asc, eq, sql, TransactionRollbackError } from 'drizzle-orm';
import { db } from '../client';
import {
  customField,
  customFieldOption,
  issue,
  issueFieldOption,
  issueFieldValue,
  project,
  projectColumn,
  projectTemplate,
  team,
  workspace,
} from '../schema';

// The data steps of migration 0275. The test seeds the rows, runs the migration and reads them in
// one transaction, then rolls it back: the migration updates every project in the database.

const FIELDS = [
  { fieldType: 'text', before: ['Low', 'High'], after: [] },
  { fieldType: 'select', before: ['Low', 'High'], after: ['Low', 'High'] },
  { fieldType: 'member', before: ['Low'], after: [] },
  { fieldType: 'multi_select', before: ['Low'], after: ['Low'] },
  { fieldType: 'number', before: [], after: [] },
];
// The fields whose first option the issue holds. The api never selects an option of a date field,
// so this one shows that the migration deletes nothing an issue holds.
const HELD = ['select', 'date'];

it('0275 leaves options only on the select fields of a project and of a saved template', async () => {
  const file = new URL('../../drizzle/0275_options_need_select.sql', import.meta.url);
  const statements = (await Bun.file(file).text()).split('--> statement-breakpoint');
  const snapshotOf = (key: 'before' | 'after') => ({
    settings: [{ key: 'kept', value: 'true' }],
    customFields: FIELDS.map((field, position) => ({
      id: position + 1,
      name: field.fieldType,
      fieldType: field.fieldType,
      position,
      options: field[key].map((value, index) => ({ id: index + 1, value, position: index })),
    })),
  });
  const withoutFields = { settings: [], customFields: [] };
  const after: Record<string, unknown> = {};
  try {
    await db.transaction(async (tx) => {
      const [ws] = await tx
        .insert(workspace)
        .values({ name: 'Shop', slug: `shop-${randomUUID()}` })
        .returning({ id: workspace.id });
      const [teamRow] = await tx
        .insert(team)
        .values({ workspaceId: ws!.id, name: 'Shop' })
        .returning({ id: team.id });
      const [projectRow] = await tx
        .insert(project)
        .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Shop' })
        .returning({ id: project.id });
      const projectId = projectRow!.id;
      const [column] = await tx
        .insert(projectColumn)
        .values({ projectId, name: 'To do', stateType: 'unstarted', position: 0 })
        .returning({ id: projectColumn.id });
      const [issueRow] = await tx
        .insert(issue)
        .values({ projectId, columnId: column!.id, sequenceNumber: 1, title: 'Issue' })
        .returning({ id: issue.id });
      const issueId = issueRow!.id;
      const seeded = [...FIELDS, { fieldType: 'date', before: ['Low', 'High'] }];
      for (const [position, { fieldType, before }] of seeded.entries()) {
        const [field] = await tx
          .insert(customField)
          .values({
            projectId,
            name: fieldType,
            fieldType,
            memberScope: fieldType === 'member' ? 'all' : null,
            position,
          })
          .returning({ id: customField.id });
        const fieldId = field!.id;
        if (fieldType === 'text')
          await tx.insert(issueFieldValue).values({ issueId, fieldId, valueText: 'kept' });
        if (before.length === 0) continue;
        const options = await tx
          .insert(customFieldOption)
          .values(before.map((value, index) => ({ fieldId, value, position: index })))
          .returning({ id: customFieldOption.id });
        if (HELD.includes(fieldType))
          await tx.insert(issueFieldOption).values({ issueId, fieldId, optionId: options[0]!.id });
      }
      await tx.insert(projectTemplate).values(
        [snapshotOf('before'), withoutFields].map((snapshot) => ({
          workspaceId: ws!.id,
          name: 'Shop',
          snapshot,
        })),
      );

      for (const statement of statements) await tx.execute(sql.raw(statement));

      const options = await tx
        .select({ fieldType: customField.fieldType, value: customFieldOption.value })
        .from(customFieldOption)
        .innerJoin(customField, eq(customField.id, customFieldOption.fieldId))
        .where(eq(customField.projectId, projectId))
        .orderBy(asc(customField.position), asc(customFieldOption.position));
      after.options = seeded.map(({ fieldType }) =>
        options.filter((row) => row.fieldType === fieldType).map((row) => row.value),
      );
      after.text = (
        await tx.select().from(issueFieldValue).where(eq(issueFieldValue.issueId, issueId))
      ).map((row) => row.valueText);
      after.selected = (
        await tx
          .select({ fieldType: customField.fieldType, value: customFieldOption.value })
          .from(issueFieldOption)
          .innerJoin(customFieldOption, eq(customFieldOption.id, issueFieldOption.optionId))
          .innerJoin(customField, eq(customField.id, issueFieldOption.fieldId))
          .where(eq(issueFieldOption.issueId, issueId))
          .orderBy(asc(customField.position))
      ).map((row) => [row.fieldType, row.value]);
      after.snapshots = (
        await tx
          .select({ snapshot: projectTemplate.snapshot })
          .from(projectTemplate)
          .where(eq(projectTemplate.workspaceId, ws!.id))
          .orderBy(asc(projectTemplate.id))
      ).map((row) => row.snapshot);
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }

  expect(after).toEqual({
    options: [...FIELDS.map((field) => field.after), ['Low']],
    text: ['kept'],
    selected: HELD.map((fieldType) => [fieldType, 'Low']),
    snapshots: [snapshotOf('after'), withoutFields],
  });
});
