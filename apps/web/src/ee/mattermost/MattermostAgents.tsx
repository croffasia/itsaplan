'use client';

import { Bot, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import MattermostAdminToken from './MattermostAdminToken';
import {
  useMattermostAgents,
  useSyncMattermostAgents,
  type MattermostSettings,
} from './useMattermost';

// The agents' bot accounts on the workspace's own server. The owner makes the missing ones.
export default function MattermostAgents({
  workspaceId,
  owner,
  connection,
}: {
  workspaceId: number;
  owner: boolean;
  connection: NonNullable<MattermostSettings['connection']>;
}) {
  const t = useTranslations('zuna.mattermost');
  const { data } = useMattermostAgents(workspaceId);
  const sync = useSyncMattermostAgents(workspaceId);
  const failed = sync.data?.failed ?? [];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 border-b pb-3">
        <h2 className="text-base font-semibold">{t('agents')}</h2>
        {owner && connection.adminUsername && (
          <Button
            size="sm"
            variant="outline"
            disabled={sync.isPending}
            onClick={() => sync.mutate(undefined, { onSuccess: () => toast.success(t('synced')) })}
          >
            <RefreshCw className={sync.isPending ? 'animate-spin' : undefined} />
            {t('syncAgents')}
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{t('agentsHint')}</p>
      {!connection.matchByEmail && <p className="text-sm text-warning">{t('agentsNeedsMatch')}</p>}
      {owner && <MattermostAdminToken workspaceId={workspaceId} connection={connection} />}
      {!connection.adminUsername && <p className="text-sm text-warning">{t('agentsNeedAdmin')}</p>}
      {!data ? (
        <Skeleton className="h-16 w-full" />
      ) : data.bots.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noAgents')}</p>
      ) : (
        <ul className="divide-y">
          {data.bots.map((bot) => (
            <li key={bot.agentId} className="flex items-center gap-3 py-2.5 text-sm">
              <Bot className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{bot.agentName}</span>
              <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                {bot.botUsername ? `@${bot.botUsername}` : t('noBot')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {failed.length > 0 && (
        <div className="flex flex-col gap-1 text-sm text-destructive">
          {failed.map((one) => (
            <p key={one.agent}>{t('syncFailed', one)}</p>
          ))}
          <p className="text-muted-foreground">{t('agentsPermission')}</p>
        </div>
      )}
    </section>
  );
}
