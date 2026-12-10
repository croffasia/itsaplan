'use client';

import { useTranslations } from 'next-intl';
import SectionPageView from '@/components/common/page/SectionPageView';
import { Skeleton } from '@/components/ui/skeleton';
import { useWorkspaceQuery } from '@/services/workspaces.service';
import MattermostAgents from './MattermostAgents';
import MattermostConnectionForm from './MattermostConnectionForm';
import MattermostLinkAdd from './MattermostLinkAdd';
import MattermostLinkRow from './MattermostLinkRow';
import { useConnectMattermost, useDisconnectMattermost, useMattermost } from './useMattermost';

// The owner connects the server; the owner and admins link projects to its channels.
export default function WorkspaceMattermostPage({ workspaceId }: { workspaceId: number }) {
  const t = useTranslations('zuna.mattermost');
  const { data } = useMattermost(workspaceId);
  const owner = useWorkspaceQuery(workspaceId).data?.role === 'owner';
  const connect = useConnectMattermost(workspaceId);
  const disconnect = useDisconnectMattermost(workspaceId);
  const posting = data?.connection ?? data?.instance ?? null;

  return (
    <SectionPageView title={t('title')} description={t('description')}>
      {!data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="flex flex-col gap-10">
          <section className="flex flex-col gap-4">
            <h2 className="border-b pb-3 text-base font-semibold">{t('server')}</h2>
            {posting && (
              <p className="text-sm" dir="ltr">
                {t('connectedAs', { bot: `@${posting.botUsername}`, server: posting.serverUrl })}
              </p>
            )}
            {!data.connection && data.instance && (
              <p className="text-sm text-muted-foreground">{t('usingInstance')}</p>
            )}
            {owner ? (
              <MattermostConnectionForm
                key={data.connection?.updatedAt ?? 'new'}
                connection={data.connection}
                connect={connect}
                disconnect={disconnect}
              />
            ) : (
              !posting && <p className="text-sm text-muted-foreground">{t('ownerOnly')}</p>
            )}
          </section>
          {posting && (
            <section className="flex flex-col gap-4">
              <h2 className="border-b pb-3 text-base font-semibold">{t('channels')}</h2>
              {data.links.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('noLinks')}</p>
              ) : (
                <ul className="divide-y">
                  {data.links.map((link) => (
                    <MattermostLinkRow key={link.id} workspaceId={workspaceId} link={link} />
                  ))}
                </ul>
              )}
              <MattermostLinkAdd workspaceId={workspaceId} projects={data.projects} />
            </section>
          )}
          {data.connection && (
            <MattermostAgents
              workspaceId={workspaceId}
              owner={owner}
              connection={data.connection}
            />
          )}
        </div>
      )}
    </SectionPageView>
  );
}
