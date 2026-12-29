'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import LoadFailed from '@/components/common/page/LoadFailed';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import ReleaseOverview from './components/ReleaseOverview';
import ReleaseForm from './components/ReleaseForm';
import { canKeepReleaseData, useCreateRelease, useReleases } from './services/releases.service';

export default function ReleasesPage({ teamId }: { teamId: number }) {
  const t = useTranslations('releases');
  const query = useReleases(teamId);
  const team = canKeepReleaseData(query.error) ? query.data : undefined;
  const [selected, setSelected] = useState<number>();
  const [creatingFor, setCreatingFor] = useState<number>();
  const create = useCreateRelease(teamId);
  const active = team?.releases.find((item) => item.id === selected) ?? team?.releases[0];
  // New releases arrive first. Keep the open release and its drafts on screen.
  if (active && selected !== active.id) setSelected(active.id);
  const start = () => setCreatingFor(teamId);

  return (
    <SectionPageView
      title={t('title')}
      description={team && !team.canManage ? t('readOnly') : t('description')}
      wide
      toolbar={
        team &&
        active && (
          <PageToolbar
            create={team.canManage && <PageCreateButton label={t('create')} onClick={start} />}
          >
            <Select value={String(active.id)} onValueChange={(id) => setSelected(Number(id))}>
              <SelectTrigger aria-label={t('title')} className="max-w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {team.releases.map((item) => (
                  <SelectItem key={item.id} value={String(item.id)}>
                    <bdi>{item.name}</bdi> · {t(`stages.${item.stage}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PageToolbar>
        )
      }
    >
      {query.isPending && <ListSkeleton />}
      {query.isError && <LoadFailed onRetry={() => void query.refetch()} />}
      {team && !active && (
        <EmptyState
          title={t('empty')}
          description={team.canManage ? t('description') : t('readOnly')}
        >
          {team.canManage && (
            <Button onClick={start}>
              <Plus />
              {t('create')}
            </Button>
          )}
        </EmptyState>
      )}
      {team && active && (
        <ReleaseOverview key={active.id} teamId={teamId} team={team} id={active.id} />
      )}
      {team?.canManage && creatingFor === teamId && (
        <ReleaseForm
          team={team}
          pending={create.isPending}
          onClose={() => setCreatingFor(undefined)}
          onSubmit={(fields) =>
            create.mutate(fields, {
              onSuccess: (release) => {
                setSelected(release.id);
                setCreatingFor(undefined);
              },
            })
          }
        />
      )}
    </SectionPageView>
  );
}
