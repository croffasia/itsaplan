import { isDeepStrictEqual } from 'node:util';
import {
  db,
  agentFieldTrigger,
  aiAgent,
  customField,
  customFieldOption,
  issueFieldMember,
  issueFieldOption,
  issueFieldValue,
} from '@repo/db';
import { and, asc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { getIssueTypeById } from '#modules/issue-types/service';

// Data access for custom fields and their options. Every field belongs to a
// project. A field with issue_type_id NULL is project-wide (applies to every
// issue in its project); a field with issue_type_id set only applies to issues
// of that type. Deleting a field removes its options and any values/selections
// set on issues (ON DELETE CASCADE on the field_id foreign keys).

export type CustomFieldType =
  | 'text'
  | 'markdown'
  | 'url'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'datetime_range'
  | 'select'
  | 'multi_select'
  | 'member'
  | 'multi_member';

// Who a member field may hold. Null for every other field type.
export type MemberScope = 'all' | 'humans' | 'agents';

export interface CustomFieldOptionRow {
  id: number;
  value: string;
  color: string;
  position: number;
}

export interface CustomFieldRow {
  id: number;
  issueTypeId: number | null;
  name: string;
  fieldType: CustomFieldType;
  memberScope: MemberScope | null;
  showInBody: boolean;
  position: number;
  options: CustomFieldOptionRow[];
}

export function mapField(
  row: typeof customField.$inferSelect,
  options: CustomFieldOptionRow[],
): CustomFieldRow {
  return {
    id: row.id,
    issueTypeId: row.issueTypeId,
    name: row.name,
    fieldType: row.fieldType as CustomFieldType,
    memberScope: row.memberScope as MemberScope | null,
    showInBody: row.showInBody,
    position: row.position,
    options,
  };
}

export function mapOption(row: typeof customFieldOption.$inferSelect): CustomFieldOptionRow {
  return { id: row.id, value: row.value, color: row.color, position: row.position };
}

// Loads the options for the given field ids, grouped by field, each list ordered
// by position. Returns an empty map for no ids.
async function optionsByField(
  fieldIds: number[],
  executor: typeof db | Transaction = db,
): Promise<Map<number, CustomFieldOptionRow[]>> {
  const byField = new Map<number, CustomFieldOptionRow[]>();
  if (fieldIds.length === 0) return byField;
  const rows = await executor
    .select()
    .from(customFieldOption)
    .where(inArray(customFieldOption.fieldId, fieldIds))
    .orderBy(customFieldOption.position);
  for (const o of rows) {
    let list = byField.get(o.fieldId);
    if (!list) byField.set(o.fieldId, (list = []));
    list.push(mapOption(o));
  }
  return byField;
}

// Fields of one project. With issueTypeId, returns the project-wide fields plus
// that type's own fields; without it, only the project-wide fields. With allTypes,
// returns every field of the project regardless of type scope (used by the board
// payload, which filters by type on the client).
export async function listCustomFields(
  projectId: number,
  opts: { issueTypeId?: number; allTypes?: boolean } = {},
): Promise<CustomFieldRow[]> {
  const conds: SQL[] = [eq(customField.projectId, projectId)];
  if (!opts.allTypes) {
    if (opts.issueTypeId != null) {
      conds.push(
        or(isNull(customField.issueTypeId), eq(customField.issueTypeId, opts.issueTypeId))!,
      );
    } else {
      conds.push(isNull(customField.issueTypeId));
    }
  }
  const fields = await db
    .select()
    .from(customField)
    .where(and(...conds))
    .orderBy(asc(customField.position));
  const options = await optionsByField(fields.map((f) => f.id));
  return fields.map((f) => mapField(f, options.get(f.id) ?? []));
}

// The ids of the member fields of the given projects an agent can be set into: the ones
// whose scope holds agents. These are the fields an agent may carry a run trigger for.
export async function listAgentMemberFieldIds(projectIds: number[]): Promise<number[]> {
  if (projectIds.length === 0) return [];
  const rows = await db
    .select({ id: customField.id })
    .from(customField)
    .where(
      and(
        inArray(customField.projectId, projectIds),
        inArray(customField.fieldType, ['member', 'multi_member']),
        inArray(customField.memberScope, ['all', 'agents']),
      ),
    );
  return rows.map((r) => r.id);
}

// One field by id, scoped to its project so a field id from another project is
// not matched. Returns null when no field of that id exists in the project.
export async function getCustomFieldById(
  projectId: number,
  id: number,
  tx?: Transaction,
): Promise<CustomFieldRow | null> {
  const query = (tx ?? db)
    .select()
    .from(customField)
    .where(and(eq(customField.id, id), eq(customField.projectId, projectId)));
  // Serialize edits before reading the options. A waiting editor must compare
  // against the previous save, including any options it added or removed.
  const [row] = await (tx ? query.for('update') : query);
  if (!row) return null;
  const options = await optionsByField([id], tx);
  return mapField(row, options.get(id) ?? []);
}

export async function createCustomField(input: {
  projectId: number;
  issueTypeId?: number | null;
  name: string;
  fieldType: CustomFieldType;
  memberScope?: MemberScope | null;
  showInBody?: boolean;
  options?: string[];
}): Promise<CustomFieldRow> {
  const issueTypeId = input.issueTypeId ?? null;
  if (issueTypeId != null) {
    const type = await getIssueTypeById(issueTypeId);
    if (!type || type.projectId !== input.projectId) {
      throw new HttpError(400, 'issueTypeId does not belong to this project');
    }
  }
  const [{ pos }] = await db
    .select({ pos: sql<number>`COALESCE(MAX(${customField.position}), -1) + 1` })
    .from(customField)
    .where(
      and(
        eq(customField.projectId, input.projectId),
        sql`${customField.issueTypeId} IS NOT DISTINCT FROM ${issueTypeId}`,
      ),
    );
  const options = holdsOptions(input.fieldType) ? (input.options ?? []) : [];
  // One transaction, so a rejected option list leaves no field behind.
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(customField)
      .values({
        projectId: input.projectId,
        issueTypeId,
        name: input.name,
        fieldType: input.fieldType,
        memberScope: holdsMembers(input.fieldType) ? (input.memberScope ?? 'all') : null,
        showInBody: input.showInBody ?? false,
        position: Number(pos),
      })
      .returning({ id: customField.id });
    if (options.length > 0) {
      await tx
        .insert(customFieldOption)
        .values(options.map((value, index) => ({ fieldId: row.id, value, position: index })));
    }
    return row.id;
  });
  return (await getCustomFieldById(input.projectId, id))!;
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function holdsOptions(fieldType: CustomFieldType): boolean {
  return fieldType === 'select' || fieldType === 'multi_select';
}

// The field types that hold people: one in 'member', several in 'multi_member'. Both
// carry a member scope.
export function holdsMembers(fieldType: string): boolean {
  return fieldType === 'member' || fieldType === 'multi_member';
}

// Every value issues hold in the field: the scalar rows, the selections of its options
// and the people it holds. A value is written into the column of the type it was set
// under, so it is unreadable once the field carries another type.
async function clearFieldValues(tx: Transaction, fieldId: number): Promise<void> {
  await tx.delete(issueFieldValue).where(eq(issueFieldValue.fieldId, fieldId));
  await tx.delete(issueFieldOption).where(eq(issueFieldOption.fieldId, fieldId));
  await tx.delete(issueFieldMember).where(eq(issueFieldMember.fieldId, fieldId));
}

// Clears the members a narrowed scope no longer allows, leaving the rest in place.
// An agent is a member whose user id backs an ai_agent row.
async function clearMembersOutOfScope(
  tx: Transaction,
  fieldId: number,
  scope: MemberScope,
): Promise<void> {
  if (scope === 'all') return;
  const isAgent = sql`EXISTS (SELECT 1 FROM ${aiAgent} WHERE ${aiAgent.userId} = ${issueFieldValue.valueUserId})`;
  await tx
    .update(issueFieldValue)
    .set({ valueUserId: null })
    .where(
      and(eq(issueFieldValue.fieldId, fieldId), scope === 'humans' ? isAgent : sql`NOT ${isAgent}`),
    );
  const isAgentMember = sql`EXISTS (SELECT 1 FROM ${aiAgent} WHERE ${aiAgent.userId} = ${issueFieldMember.userId})`;
  await tx
    .delete(issueFieldMember)
    .where(
      and(
        eq(issueFieldMember.fieldId, fieldId),
        scope === 'humans' ? isAgentMember : sql`NOT ${isAgentMember}`,
      ),
    );
}

// Writes the option list a select field should end up with. An option that arrives
// with an id of the field is renamed in place, so the issues holding it keep it; one that
// is left out is deleted, and its selections go with it. Only the first entry with an id
// renames that option: a repeat, like an unknown id, is a new option.
async function syncOptions(
  tx: Transaction,
  fieldId: number,
  existing: CustomFieldOptionRow[],
  next: { id?: number; value: string }[],
): Promise<void> {
  const values = next.map((o) => o.value);
  if (new Set(values).size !== values.length) {
    throw new HttpError(400, 'Option values must be unique');
  }
  const free = new Set(existing.map((o) => o.id));
  const renamed: { id: number; value: string; position: number }[] = [];
  const added: { fieldId: number; value: string; position: number }[] = [];
  for (const [position, { id, value }] of next.entries()) {
    if (id != null && free.delete(id)) renamed.push({ id, value, position });
    else added.push({ fieldId, value, position });
  }
  if (free.size > 0) {
    await tx.delete(customFieldOption).where(inArray(customFieldOption.id, [...free]));
  }
  if (renamed.length > 0) {
    // UNIQUE(field_id, value) is checked row by row, so a rename into a value another
    // renamed option still holds would fail by row order. Each renamed option first takes
    // a value no option holds before or after: '#' repeated before its id.
    const taken = new Set([...existing.map((o) => o.value), ...values]);
    const placeholder = (id: number) => {
      let value = `#${id}`;
      while (taken.has(value)) value = `#${value}`;
      return value;
    };
    await writeOptions(
      tx,
      renamed.map((o) => ({ ...o, value: placeholder(o.id) })),
    );
    await writeOptions(tx, renamed);
  }
  if (added.length > 0) await tx.insert(customFieldOption).values(added);
}

async function writeOptions(
  tx: Transaction,
  rows: { id: number; value: string; position: number }[],
): Promise<void> {
  const ids = sql.param(rows.map((o) => o.id));
  const values = sql.param(rows.map((o) => o.value));
  const positions = sql.param(rows.map((o) => o.position));
  await tx
    .update(customFieldOption)
    .set({ value: sql`next.value`, position: sql`next.position` })
    .from(
      sql`unnest(${ids}::int[], ${values}::text[], ${positions}::int[]) AS next(id, value, position)`,
    )
    .where(eq(customFieldOption.id, sql`next.id`));
}

// Updates a field, scoped to its project. Returns null when no field of that id
// exists in the project. A field can be reshaped after creation, and the values
// issues already hold follow the reshape: changing the type clears them (a member
// field that comes to hold several people keeps the one it held), narrowing
// a member scope clears the ones it no longer allows, and dropping an option clears
// the selections of it.
export async function updateCustomField(
  projectId: number,
  id: number,
  patch: {
    onlyIfUnchanged?: CustomFieldRow;
    name?: string;
    showInBody?: boolean;
    fieldType?: CustomFieldType;
    memberScope?: MemberScope;
    options?: { id?: number; value: string }[];
  },
): Promise<CustomFieldRow | null> {
  return db.transaction(async (tx) => {
    const current = await getCustomFieldById(projectId, id, tx);
    if (!current) return null;
    if (patch.onlyIfUnchanged && !isDeepStrictEqual(current, patch.onlyIfUnchanged)) {
      throw new HttpError(
        409,
        'This custom field changed. Reopen it to review the latest settings before saving.',
      );
    }

    const fieldType = patch.fieldType ?? current.fieldType;
    const typeChanged = fieldType !== current.fieldType;
    // A field that has just become a member field carries no scope yet, so it starts
    // at the same default a new one gets; one that held people already keeps its scope.
    let memberScope: MemberScope | null = null;
    if (holdsMembers(fieldType)) {
      memberScope = patch.memberScope ?? current.memberScope ?? 'all';
    }
    const scopeChanged = memberScope !== null && memberScope !== current.memberScope;

    const [updated] = await tx
      .update(customField)
      .set({
        name: patch.name ?? current.name,
        showInBody: patch.showInBody ?? current.showInBody,
        fieldType,
        memberScope,
      })
      .where(and(eq(customField.id, id), eq(customField.projectId, projectId)))
      .returning();

    if (typeChanged) {
      const kept =
        current.fieldType === 'member' && fieldType === 'multi_member'
          ? await tx
              .select({
                issueId: issueFieldValue.issueId,
                fieldId: issueFieldValue.fieldId,
                userId: sql<string>`${issueFieldValue.valueUserId}`,
              })
              .from(issueFieldValue)
              .where(and(eq(issueFieldValue.fieldId, id), isNotNull(issueFieldValue.valueUserId)))
          : [];
      await clearFieldValues(tx, id);
      if (kept.length > 0) {
        await tx.insert(issueFieldMember).values(kept);
        // The people carried over were checked against the old scope.
        if (memberScope !== null && scopeChanged) await clearMembersOutOfScope(tx, id, memberScope);
      }
      if (!holdsOptions(fieldType)) {
        await tx.delete(customFieldOption).where(eq(customFieldOption.fieldId, id));
      }
    } else if (memberScope !== null && scopeChanged) {
      await clearMembersOutOfScope(tx, id, memberScope);
    }

    // A field that no longer takes agents drops its agent triggers: kept, they would
    // arm again on their own once the field takes agents anew.
    if (!holdsMembers(fieldType) || memberScope === 'humans') {
      await tx.delete(agentFieldTrigger).where(eq(agentFieldTrigger.fieldId, id));
    }

    if (patch.options && holdsOptions(fieldType)) {
      await syncOptions(tx, id, current.options, patch.options);
    }

    const options = await optionsByField([id], tx);
    return mapField(updated, options.get(id) ?? []);
  });
}

// Deletes a field, scoped to its project. Returns true when a row was removed.
export async function deleteCustomField(projectId: number, id: number): Promise<boolean> {
  const deleted = await db
    .delete(customField)
    .where(and(eq(customField.id, id), eq(customField.projectId, projectId)))
    .returning({ id: customField.id });
  return deleted.length > 0;
}
