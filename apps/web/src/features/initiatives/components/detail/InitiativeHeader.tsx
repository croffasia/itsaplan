'use client';

import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Initiative, InitiativePatch } from '@/lib/api/endpoints/initiatives';
import {
  useInitiativeLabelOptionsQuery,
  useInitiativeOwnerOptionsQuery,
  useSetInitiativeFavorite,
  useUpdateInitiative,
} from '@/services/initiatives.service';
import { parseDate } from '@/utils/dates';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import AssigneeSelect from '@/components/common/fields/AssigneeSelect';
import DatePill from '@/components/common/fields/DatePill';
import LabelsSelect from '@/components/common/fields/LabelsSelect';
import PrioritySelect from '@/components/common/fields/PrioritySelect';
import InitiativeStatusSelect from '@/components/common/fields/InitiativeStatusSelect';
import HealthBadge from '@/components/common/HealthBadge';
import HealthInfoPopover from '../shared/HealthInfoPopover';
import InitiativeFavoriteButton from '../shared/InitiativeFavoriteButton';
import InitiativeTeamPill from '../shared/InitiativeTeamPill';
import ProgressBar from '@/components/common/ProgressBar';
import InitiativeActions from './InitiativeActions';
import InitiativeHeaderTitle from './InitiativeHeaderTitle';

// The initiative detail header. The pills patch the initiative inline; title and
// description are read-only here and edited from the overflow menu dialog, which
// is also the only way in on a narrow screen, where the pills are not shown. Its owner is one
// of the workspace's people; its labels come from the projects of its lead team and of its
// issues. `projectKey` is the project it is open in, or null under Home.
export default function InitiativeHeader({
  initiative,
  projectKey,
}: {
  initiative: Initiative;
  projectKey: string | null;
}) {
  const t = useTranslations('initiatives');
  const update = useUpdateInitiative(projectKey);
  const setFavorite = useSetInitiativeFavorite();
  const people = useInitiativeOwnerOptionsQuery(initiative.workspaceId).data;
  const labelOptions = useInitiativeLabelOptionsQuery(initiative.workspaceId, {
    initiativeId: initiative.id,
  }).data;
  const hasDescription = initiative.description.trim().length > 0;
  // The calendars grey out days that would put one date on the wrong side of the
  // other. Equal dates are allowed.
  const latestStart = parseDate(initiative.targetDate);
  const earliestTarget = parseDate(initiative.startDate);

  const patch = (p: InitiativePatch) => update.mutate({ id: initiative.id, patch: p });

  const toggleLabel = (labelId: number) => {
    const next = initiative.labelIds.includes(labelId)
      ? initiative.labelIds.filter((id) => id !== labelId)
      : [...initiative.labelIds, labelId];
    patch({ labelIds: next });
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b px-4 py-2.5 sm:px-6 lg:px-7">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <InitiativeHeaderTitle title={initiative.title} />
          {hasDescription && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={t('showDescription')}
                  className="rounded p-0.5 text-muted-foreground/60 hover:text-foreground"
                >
                  <Info className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80">
                <div className="text-sm font-semibold">{initiative.title}</div>
                <p className="mt-1.5 max-h-64 overflow-y-auto text-sm whitespace-pre-wrap text-muted-foreground">
                  {initiative.description}
                </p>
              </PopoverContent>
            </Popover>
          )}
        </div>

        {/* Narrow screens wrap these into three rows that push the tabs off the
            fold; there the same fields are edited from the overflow menu dialog. */}
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          <span className="mx-1 h-4 w-px bg-border" />

          <InitiativeTeamPill initiative={initiative} onChange={(teamId) => patch({ teamId })} />
          <InitiativeStatusSelect
            value={initiative.status}
            onChange={(status) => patch({ status })}
          />
          <AssigneeSelect
            people={people}
            value={initiative.ownerUserId}
            onChange={(ownerUserId) => patch({ ownerUserId })}
            placeholder={t('noOwner')}
          />
          <PrioritySelect
            value={initiative.priority ?? ''}
            onChange={(v) => patch({ priority: v || null })}
          />
          <DatePill
            value={initiative.startDate}
            placeholder={t('startDate')}
            onChange={(v) => patch({ startDate: v })}
            disabled={latestStart ? { after: latestStart } : undefined}
          />
          <DatePill
            value={initiative.targetDate}
            placeholder={t('targetDate')}
            onChange={(v) => patch({ targetDate: v })}
            disabled={earliestTarget ? { before: earliestTarget } : undefined}
          />
          {labelOptions && labelOptions.labels.length > 0 && (
            <LabelsSelect
              labels={labelOptions.labels}
              groups={labelOptions.groups}
              value={initiative.labelIds}
              onToggle={toggleLabel}
            />
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <div className="flex items-center gap-1">
          <HealthInfoPopover />
          <HealthBadge health={initiative.health} />
        </div>
        <ProgressBar progress={initiative.progress} />
        <InitiativeFavoriteButton
          favorite={initiative.favorite}
          disabled={setFavorite.isPending}
          onToggle={() => setFavorite.mutate({ id: initiative.id, favorite: !initiative.favorite })}
        />
        <InitiativeActions initiative={initiative} projectKey={projectKey} />
      </div>
    </div>
  );
}
