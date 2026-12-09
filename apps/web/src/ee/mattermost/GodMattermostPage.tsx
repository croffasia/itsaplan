'use client';

import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import GodSectionPage from '@/features/god/components/GodSectionPage';
import MattermostConnectionForm from './MattermostConnectionForm';
import {
  useDeleteInstanceMattermost,
  useInstanceMattermost,
  useSetInstanceMattermost,
} from './useMattermost';

export default function GodMattermostPage() {
  const t = useTranslations('zuna.mattermost');
  const { data, isPending } = useInstanceMattermost();
  const connect = useSetInstanceMattermost();
  const disconnect = useDeleteInstanceMattermost();

  return (
    <GodSectionPage slug="mattermost">
      {isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="flex flex-col gap-4">
          {data && (
            <p className="text-sm" dir="ltr">
              {t('connectedAs', { bot: `@${data.botUsername}`, server: data.serverUrl })}
            </p>
          )}
          <MattermostConnectionForm
            key={data?.updatedAt ?? 'new'}
            connection={data ?? null}
            connect={connect}
            disconnect={disconnect}
          />
        </div>
      )}
    </GodSectionPage>
  );
}
