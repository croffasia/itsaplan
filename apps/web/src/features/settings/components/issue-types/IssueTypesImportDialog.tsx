'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { colorDot } from '@/components/common/fields/colorDot';
import Modal from '@/components/common/overlay/Modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCreateIssueType, useUpdateIssueType } from '../../services/settings.service';
import type { PlannedIssueType } from '../../utils/issueTypesTransfer';
import { useTransferActionLabel } from '../../utils/transferAction';

// Confirms an issue types paste before applying it: lists each incoming type and
// whether it is created or updates an existing type's color. On confirm, new types are
// created and matched types have their color updated. After a failure the types
// already applied are marked, and Apply sends only the rest.
export default function IssueTypesImportDialog({
  projectKey,
  planned,
  onClose,
}: {
  projectKey: string;
  planned: PlannedIssueType[];
  onClose: () => void;
}) {
  const t = useTranslations('settings.issueTypes');
  const tCommon = useTranslations('common');
  const actionLabel = useTransferActionLabel();
  const createIssueType = useCreateIssueType(projectKey);
  const updateIssueType = useUpdateIssueType(projectKey);
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState<ReadonlySet<string>>(new Set());

  const applicable = planned.filter((t) => t.action !== 'unchanged' && !applied.has(t.name));

  async function apply() {
    setBusy(true);
    const done = new Set(applied);
    const mark = (type: PlannedIssueType) => {
      done.add(type.name);
      setApplied(new Set(done));
    };
    try {
      for (const type of applicable) {
        if (type.action === 'create') {
          await createIssueType.mutateAsync({
            name: type.name,
            icon: type.icon || undefined,
            color: type.color,
            isDefault: false,
          });
          mark(type);
        } else if (type.action === 'update' && type.existingId != null) {
          await updateIssueType.mutateAsync({ id: type.existingId, patch: { color: type.color } });
          mark(type);
        }
      }
      const count = (action: PlannedIssueType['action']) =>
        planned.filter((type) => type.action === action && done.has(type.name)).length;
      toast.success(t('imported', { created: count('create'), updated: count('update') }));
      onClose();
    } catch {
      // The failed mutation is toasted by the global handler; keep the dialog open.
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t('importTitle')}
      description={t('importSummary', { count: applicable.length })}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button onClick={apply} disabled={busy || applicable.length === 0}>
            {t('importApply', { count: applicable.length })}
          </Button>
        </>
      }
    >
      <div className="max-h-[50vh] divide-y divide-border/60 overflow-y-auto rounded-md border border-border/60">
        {planned.map((type) => (
          <div key={type.name} className="flex items-center gap-3 px-3 py-2.5">
            {colorDot(type.color)}
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{type.name}</span>
            <Badge
              variant={type.action === 'unchanged' ? 'outline' : 'secondary'}
              className="shrink-0 px-1.5 py-0 text-[10px] font-normal"
            >
              {actionLabel(applied.has(type.name) ? 'applied' : type.action)}
            </Badge>
          </div>
        ))}
      </div>
    </Modal>
  );
}
