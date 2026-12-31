'use client';

import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Initiative, InitiativePatch } from '@/lib/api/endpoints/initiatives';
import { useSetInitiativeFavorite, useUpdateInitiative } from '@/services/initiatives.service';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import InitiativeFields from '@/components/common/fields/InitiativeFields';
import HealthBadge from '@/components/common/HealthBadge';
import HealthInfoPopover from '../shared/HealthInfoPopover';
import InitiativeFavoriteButton from '../shared/InitiativeFavoriteButton';
import InitiativeTeamPill from '../shared/InitiativeTeamPill';
import ProgressBar from '@/components/common/ProgressBar';
import InitiativeActions from './InitiativeActions';
import InitiativeHeaderTitle from './InitiativeHeaderTitle';

// The initiative detail header. The pills patch the initiative inline, or show its values to
// someone who may not edit it; title and description are read-only here and edited from the
// overflow menu dialog, which is also the only way in on a narrow screen, where the pills are not
// shown. `projectKey` is the project it is open in, or null under Home.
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
  const hasDescription = initiative.description.trim().length > 0;

  const patch = (p: InitiativePatch) => update.mutate({ id: initiative.id, patch: p });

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
                  className="rounded p-0.5 text-subtle-foreground hover:text-foreground"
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
          <InitiativeFields
            initiative={initiative}
            onPatch={patch}
            readOnly={!initiative.editable}
          />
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
