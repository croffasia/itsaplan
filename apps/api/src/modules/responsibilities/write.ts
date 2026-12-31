import {
  customField,
  db,
  issue,
  issueFieldMember,
  issueFieldValue,
  projectResponsibility,
  type DbExecutor,
} from '@repo/db';
import { and, eq, isNull } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import type { MatrixEdit } from './model';

// Lock the field, mapping and issue through the write. Another matrix editor may have
// reassigned the role, or a project manager may have repurposed its field.
export async function writeAssignment(
  projectId: number,
  issueId: number,
  fieldId: number,
  edit: MatrixEdit | undefined,
  multiple: boolean,
  write: (tx: DbExecutor) => Promise<void>,
) {
  if (!edit) return write(db);
  await db.transaction(async (tx) => {
    const conflict = new HttpError(409, 'The assignment or field changed. Reopen the matrix.');
    const [field] = await tx
      .select({ type: customField.fieldType })
      .from(customField)
      .where(
        and(
          eq(customField.id, fieldId),
          eq(customField.projectId, projectId),
          isNull(customField.issueTypeId),
        ),
      )
      .for('share');
    if (field?.type !== (multiple ? 'multi_member' : 'member')) throw conflict;
    const [config] = await tx
      .select()
      .from(projectResponsibility)
      .where(eq(projectResponsibility.projectId, projectId))
      .for('share');
    if (!config?.enabled || config[edit.role] !== fieldId) throw conflict;
    const [current] = await tx
      .select({ id: issue.id })
      .from(issue)
      .where(and(eq(issue.id, issueId), eq(issue.projectId, projectId), isNull(issue.archivedAt)))
      .for('update');
    if (!current) throw conflict;
    const rows = multiple
      ? await tx
          .select({ id: issueFieldMember.userId })
          .from(issueFieldMember)
          .where(and(eq(issueFieldMember.issueId, issueId), eq(issueFieldMember.fieldId, fieldId)))
      : await tx
          .select({ id: issueFieldValue.valueUserId })
          .from(issueFieldValue)
          .where(and(eq(issueFieldValue.issueId, issueId), eq(issueFieldValue.fieldId, fieldId)));
    const previous = new Set(edit.previous);
    const ids = rows.flatMap((row) => row.id ?? []);
    if (previous.size !== ids.length || ids.some((id) => !previous.has(id))) throw conflict;
    await write(tx);
  });
}
