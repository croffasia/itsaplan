'use client';

import { useTranslations } from 'next-intl';
import type { Initiative, InitiativePatch } from '@/lib/api/endpoints/initiatives';
import {
  useInitiativeLabelOptionsQuery,
  useInitiativeOwnerOptionsQuery,
} from '@/services/initiatives.service';
import { parseDate } from '@/utils/dates';
import { ownerChoices } from '@/utils/initiativeOwners';
import AssigneeSelect from './AssigneeSelect';
import DatePill from './DatePill';
import InitiativeStatusSelect from './InitiativeStatusSelect';
import LabelsSelect from './LabelsSelect';
import PrioritySelect from './PrioritySelect';

// The pills that change an initiative in place, laid out by the row that holds them. Its owner is
// one of the workspace's active people (ownerChoices); its labels come from the projects of its
// lead team and of its issues. `readOnly` shows only the fields that hold a value, as values.
export default function InitiativeFields({
  initiative,
  onPatch,
  readOnly = false,
}: {
  initiative: Initiative;
  onPatch: (patch: InitiativePatch) => void;
  readOnly?: boolean;
}) {
  const t = useTranslations('initiatives');
  const owners = useInitiativeOwnerOptionsQuery(initiative.workspaceId).data;
  const people = owners && ownerChoices(owners, initiative.owner);
  const labelOptions = useInitiativeLabelOptionsQuery(initiative.workspaceId, {
    initiativeId: initiative.id,
  }).data;
  // The calendars grey out days that would put one date on the wrong side of the
  // other. Equal dates are allowed.
  const latestStart = parseDate(initiative.targetDate);
  const earliestTarget = parseDate(initiative.startDate);

  const toggleLabel = (labelId: number) => {
    const next = initiative.labelIds.includes(labelId)
      ? initiative.labelIds.filter((id) => id !== labelId)
      : [...initiative.labelIds, labelId];
    onPatch({ labelIds: next });
  };

  return (
    <>
      <InitiativeStatusSelect
        value={initiative.status}
        onChange={(status) => onPatch({ status })}
        readOnly={readOnly}
      />
      {(!readOnly || initiative.ownerUserId) && (
        <AssigneeSelect
          people={people}
          value={initiative.ownerUserId}
          onChange={(ownerUserId) => onPatch({ ownerUserId })}
          placeholder={t('noOwner')}
          readOnly={readOnly}
        />
      )}
      {(!readOnly || initiative.priority) && (
        <PrioritySelect
          value={initiative.priority ?? ''}
          onChange={(v) => onPatch({ priority: v || null })}
          readOnly={readOnly}
        />
      )}
      {(!readOnly || initiative.startDate) && (
        <DatePill
          value={initiative.startDate}
          placeholder={t('startDate')}
          onChange={(v) => onPatch({ startDate: v })}
          disabled={latestStart ? { after: latestStart } : undefined}
          readOnly={readOnly}
        />
      )}
      {(!readOnly || initiative.targetDate) && (
        <DatePill
          value={initiative.targetDate}
          placeholder={t('targetDate')}
          onChange={(v) => onPatch({ targetDate: v })}
          disabled={earliestTarget ? { before: earliestTarget } : undefined}
          readOnly={readOnly}
        />
      )}
      {labelOptions &&
        labelOptions.labels.length > 0 &&
        (!readOnly || initiative.labelIds.length > 0) && (
          <LabelsSelect
            labels={labelOptions.labels}
            groups={labelOptions.groups}
            value={initiative.labelIds}
            onToggle={toggleLabel}
            readOnly={readOnly}
          />
        )}
    </>
  );
}
