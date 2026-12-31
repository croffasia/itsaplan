'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { LabelGroup } from '@/lib/api/endpoints/labels';
import { colorDot } from '@/components/common/fields/colorDot';
import Modal from '@/components/common/overlay/Modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  useCreateLabel,
  useCreateLabelGroup,
  useUpdateLabel,
  useUpdateLabelGroup,
} from '../../services/settings.service';
import type { LabelsImportPlan, PlannedGroup, PlannedLabel } from '../../utils/labelsTransfer';
import { useTransferActionLabel } from '../../utils/transferAction';

function ItemRow({
  color,
  name,
  meta,
  action,
}: {
  color: string;
  name: string;
  meta?: string;
  action: 'create' | 'update' | 'unchanged' | 'applied';
}) {
  const actionLabel = useTransferActionLabel();
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      {colorDot(color)}
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
      {meta && <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>}
      <Badge
        variant={action === 'unchanged' ? 'outline' : 'secondary'}
        className="shrink-0 px-1.5 py-0 text-[10px] font-normal"
      >
        {actionLabel(action)}
      </Badge>
    </div>
  );
}

// Confirms a labels paste before applying it: lists the incoming groups and labels and
// whether each is created or recolored. On confirm, groups are applied first (so new
// labels can be placed in their group), then labels. A matched label keeps its group.
// After a failure the items already applied are marked, and Apply sends only the rest.
export default function LabelsImportDialog({
  projectKey,
  plan,
  existingGroups,
  onClose,
}: {
  projectKey: string;
  plan: LabelsImportPlan;
  existingGroups: LabelGroup[];
  onClose: () => void;
}) {
  const t = useTranslations('settings.labels');
  const tCommon = useTranslations('common');
  const createGroup = useCreateLabelGroup(projectKey);
  const updateGroup = useUpdateLabelGroup(projectKey);
  const createLabel = useCreateLabel(projectKey);
  const updateLabel = useUpdateLabel(projectKey);
  const [busy, setBusy] = useState(false);
  // Keyed by `group:` or `label:` plus the name; a created group keeps its id, so a
  // retry can still place new labels in it.
  const [applied, setApplied] = useState<ReadonlyMap<string, number | null>>(new Map());

  const groupKey = (group: PlannedGroup) => `group:${group.name.toLowerCase()}`;
  const labelKey = (label: PlannedLabel) => `label:${label.name.toLowerCase()}`;
  const pending = <T extends PlannedGroup | PlannedLabel>(items: T[], key: (item: T) => string) =>
    items.filter((i) => i.action !== 'unchanged' && !applied.has(key(i)));
  const groupsToApply = pending(plan.groups, groupKey);
  const labelsToApply = pending(plan.labels, labelKey);
  const applicable = groupsToApply.length + labelsToApply.length;

  async function apply() {
    setBusy(true);
    const done = new Map(applied);
    const mark = (key: string, id: number | null = null) => {
      done.set(key, id);
      setApplied(new Map(done));
    };
    try {
      // Resolve a group name to an id: seed with existing groups, then add created ones.
      const groupIdByName = new Map<string, number>(
        existingGroups.map((g) => [g.name.toLowerCase(), g.id]),
      );
      for (const group of plan.groups) {
        const id = done.get(groupKey(group));
        if (id != null) groupIdByName.set(group.name.toLowerCase(), id);
      }

      for (const group of groupsToApply) {
        if (group.action === 'create') {
          const row = (await createGroup.mutateAsync({
            name: group.name,
            color: group.color,
          })) as LabelGroup;
          groupIdByName.set(group.name.toLowerCase(), row.id);
          mark(groupKey(group), row.id);
        } else if (group.action === 'update' && group.existingId != null) {
          await updateGroup.mutateAsync({ id: group.existingId, patch: { color: group.color } });
          mark(groupKey(group));
        }
      }

      for (const label of labelsToApply) {
        if (label.action === 'create') {
          const groupId = label.group
            ? (groupIdByName.get(label.group.toLowerCase()) ?? null)
            : null;
          await createLabel.mutateAsync({ name: label.name, color: label.color, groupId });
          mark(labelKey(label));
        } else if (label.action === 'update' && label.existingId != null) {
          await updateLabel.mutateAsync({ id: label.existingId, patch: { color: label.color } });
          mark(labelKey(label));
        }
      }

      const count = (action: PlannedGroup['action']) =>
        plan.groups.filter((g) => g.action === action && done.has(groupKey(g))).length +
        plan.labels.filter((l) => l.action === action && done.has(labelKey(l))).length;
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
      description={t('importSummary', { count: applicable })}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button onClick={apply} disabled={busy || applicable === 0}>
            {t('importApply', { count: applicable })}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {plan.groups.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {t('groups')}
            </p>
            <div className="divide-y divide-border/60 overflow-hidden rounded-md border border-border/60">
              {plan.groups.map((g) => (
                <ItemRow
                  key={g.name}
                  color={g.color}
                  name={g.name}
                  action={applied.has(groupKey(g)) ? 'applied' : g.action}
                />
              ))}
            </div>
          </div>
        )}

        {plan.labels.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {t('labels')}
            </p>
            <div className="max-h-[40vh] divide-y divide-border/60 overflow-y-auto rounded-md border border-border/60">
              {plan.labels.map((l) => (
                <ItemRow
                  key={l.name}
                  color={l.color}
                  name={l.name}
                  meta={l.group ?? t('ungrouped')}
                  action={applied.has(labelKey(l)) ? 'applied' : l.action}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
