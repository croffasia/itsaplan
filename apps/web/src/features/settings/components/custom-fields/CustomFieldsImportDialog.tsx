'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { IssueType } from '@/lib/api/endpoints/issueTypes';
import Modal from '@/components/common/overlay/Modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCreateCustomField, useCreateIssueType } from '../../services/settings.service';
import { useFieldTypeLabel } from '../../utils/fieldTypes';
import type { CustomFieldsImportPlan, PlannedField } from '../../utils/customFieldsTransfer';
import { useTransferActionLabel } from '../../utils/transferAction';

// Confirms a custom fields paste before applying it. Lists any issue types that will be
// created for scoped fields and each field with its target scope and whether it is new
// or skipped (a same-name field already exists there). On confirm, missing types are
// created first, then the fields. After a failure the fields already created are
// marked, and Apply sends only the rest.
export default function CustomFieldsImportDialog({
  projectKey,
  plan,
  existingTypes,
  onClose,
}: {
  projectKey: string;
  plan: CustomFieldsImportPlan;
  existingTypes: IssueType[];
  onClose: () => void;
}) {
  const t = useTranslations('settings.customFields');
  const tCommon = useTranslations('common');
  const fieldTypeLabel = useFieldTypeLabel();
  const actionLabel = useTransferActionLabel();
  const createIssueType = useCreateIssueType(projectKey);
  const createCustomField = useCreateCustomField(projectKey);
  const [busy, setBusy] = useState(false);
  // Keyed by `type:` or `field:` plus the name; a created type keeps its id, so a retry
  // can still scope fields to it.
  const [applied, setApplied] = useState<ReadonlyMap<string, number | null>>(new Map());

  const typeKey = (name: string) => `type:${name.toLowerCase()}`;
  const fieldKey = (field: PlannedField) => `field:${field.type ?? ''}:${field.name}`;
  const toCreate = plan.fields.filter((f) => f.action === 'create' && !applied.has(fieldKey(f)));
  const typesToCreate = plan.newTypeNames.filter((name) => !applied.has(typeKey(name)));

  async function apply() {
    setBusy(true);
    const done = new Map(applied);
    const mark = (key: string, id: number | null = null) => {
      done.set(key, id);
      setApplied(new Map(done));
    };
    try {
      const typeIdByName = new Map<string, number>(
        existingTypes.map((type) => [type.name.toLowerCase(), type.id]),
      );
      for (const name of plan.newTypeNames) {
        const id = done.get(typeKey(name));
        if (id != null) {
          typeIdByName.set(name.toLowerCase(), id);
          continue;
        }
        const row = (await createIssueType.mutateAsync({ name })) as IssueType;
        typeIdByName.set(name.toLowerCase(), row.id);
        mark(typeKey(name), row.id);
      }
      for (const field of toCreate) {
        const issueTypeId = field.type
          ? (typeIdByName.get(field.type.toLowerCase()) ?? null)
          : null;
        await createCustomField.mutateAsync({
          issueTypeId,
          name: field.name,
          fieldType: field.fieldType,
          memberScope: field.memberScope ?? undefined,
          showInBody: field.showInBody,
          options: field.options,
        });
        mark(fieldKey(field));
      }
      const created = plan.fields.filter((f) => done.has(fieldKey(f))).length;
      toast.success(
        plan.newTypeNames.length
          ? t('importedWithTypes', { created, types: plan.newTypeNames.length })
          : t('imported', { created }),
      );
      onClose();
    } catch {
      // The failed mutation is toasted by the global handler; keep the dialog open.
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t('importTitle')}
      description={
        typesToCreate.length > 0
          ? t('importSummaryWithTypes', {
              count: toCreate.length,
              types: typesToCreate.length,
              names: typesToCreate.join(', '),
            })
          : t('importSummary', { count: toCreate.length })
      }
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button onClick={apply} disabled={busy || toCreate.length === 0}>
            {t('importApply', { count: toCreate.length })}
          </Button>
        </>
      }
    >
      <div className="max-h-[50vh] divide-y divide-border/60 overflow-y-auto rounded-md border border-border/60">
        {plan.fields.map((field) => (
          <div
            key={`${field.type ?? 'global'}:${field.name}`}
            className="flex items-center gap-3 px-3 py-2.5"
          >
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{field.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {fieldTypeLabel(field.fieldType)}
            </span>
            <span className="w-28 shrink-0 truncate text-right text-xs text-muted-foreground">
              {field.type ?? t('globalShort')}
            </span>
            <Badge
              variant={field.action === 'skip' ? 'outline' : 'secondary'}
              className="w-14 shrink-0 justify-center px-1.5 py-0 text-[10px] font-normal"
            >
              {applied.has(fieldKey(field))
                ? actionLabel('applied')
                : t(field.action === 'create' ? 'actionNew' : 'actionExists')}
            </Badge>
          </div>
        ))}
      </div>
    </Modal>
  );
}
