import { useState } from 'react';
import { CalendarDays, Pencil, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReleaseChange, TeamReleases } from '@/lib/api/endpoints/releases';
import { formatDate } from '@/utils/dates';
import { Button } from '@/components/ui/button';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { canKeepReleaseData, useChangeRelease, useRelease } from '../services/releases.service';
import ReleaseChecklist from './ReleaseChecklist';
import ReleaseForm from './ReleaseForm';
import ReleaseStages from './ReleaseStages';
import ReleaseScope from './ReleaseScope';

export interface ReleaseEditor {
  save: (change: ReleaseChange, onSuccess?: () => void) => void;
  pending: boolean;
}

export default function ReleaseOverview({
  teamId,
  team,
  id,
}: {
  teamId: number;
  team: TeamReleases;
  id: number;
}) {
  const t = useTranslations('releases');
  const init = useTranslations('initiatives');
  const [editing, setEditing] = useState(false);
  const query = useRelease(teamId, id);
  const update = useChangeRelease(teamId, id);
  const failed = query.isError && <LoadFailed onRetry={() => void query.refetch()} />;
  const release = query.data;
  if (!release || !canKeepReleaseData(query.error)) return failed || <ListSkeleton />;
  const lead = team.members.find((member) => member.id === release.leadUserId);
  const editor: ReleaseEditor | undefined =
    team.canManage && release.stage !== 'released'
      ? {
          pending: update.isPending,
          save: (change, onSuccess) => {
            if (!update.isPending)
              update.mutate({ version: release.version, ...change }, { onSuccess });
          },
        }
      : undefined;

  return (
    <article className="@container flex flex-col gap-7 pb-6">
      {failed}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 dir="auto" className="text-xl font-semibold wrap-anywhere">
            {release.name}
          </h2>
          {editor && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('edit')}
              disabled={editor.pending}
              onClick={() => setEditing(true)}
            >
              <Pencil />
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
          {lead && (
            <span className="flex min-w-0 items-center gap-1.5">
              <UserRound className="size-4 shrink-0" />
              {t('lead')} <bdi className="truncate text-foreground">{lead.name}</bdi>
            </span>
          )}
          {release.targetDate && (
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-4" />
              {init('targetDate')}{' '}
              <time className="text-foreground" dateTime={release.targetDate}>
                {formatDate(release.targetDate)}
              </time>
            </span>
          )}
        </div>
      </div>
      <ReleaseStages release={release} editor={editor} />
      <div className="grid min-w-0 gap-8 @3xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <ReleaseScope teamId={teamId} release={release} editor={editor} />
        <ReleaseChecklist members={team.members} release={release} editor={editor} />
      </div>
      {editor && editing && (
        <ReleaseForm
          team={team}
          release={release}
          pending={editor.pending}
          onSubmit={(fields) => editor.save({ action: 'edit', ...fields }, () => setEditing(false))}
          onClose={() => setEditing(false)}
        />
      )}
    </article>
  );
}
