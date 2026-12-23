'use client';

import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTeamGitProviderConnectionsQuery } from '@/services/gitConnections.service';
import { useTeamQuery } from '@/services/teams.service';
import SectionPageView from '@/components/common/page/SectionPageView';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import TeamGitConnections from './TeamGitConnections';
import TeamGitEmpty from './TeamGitEmpty';
import TeamGitProviderConnectDialog from './TeamGitProviderConnectDialog';

export default function TeamGitSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams.integrations');
  const tGit = useTranslations('settings.git');
  const { data: team, isPending } = useTeamQuery(teamId);
  const [connecting, setConnecting] = useState(false);
  const runsTeam = team?.role === 'owner' || team?.role === 'manager';

  const connectionsQuery = useTeamGitProviderConnectionsQuery(runsTeam ? teamId : null);
  const connections = connectionsQuery.data;
  const blank = connections?.length === 0;
  const connect = (
    <Button
      size="sm"
      className="h-8 gap-1.5"
      aria-label={tGit('nativeConnectHostTitle')}
      onClick={() => setConnecting(true)}
    >
      <Plus className="size-3.5" />
      {tGit('nativeConnect')}
    </Button>
  );

  let content: ReactNode = null;
  if (isPending || connectionsQuery.isLoading) {
    content = <ListSkeleton rows={2} rowClassName="h-12" />;
  } else if (!runsTeam) {
    content = <p className="text-sm text-muted-foreground">{t('noAccess')}</p>;
  } else if (connectionsQuery.isLoadingError) {
    content = <LoadFailed onRetry={() => void connectionsQuery.refetch()} />;
  } else if (blank) {
    content = <TeamGitEmpty>{connect}</TeamGitEmpty>;
  } else if (connections) {
    content = <TeamGitConnections teamId={teamId} connections={connections} />;
  }

  return (
    <SectionPageView
      title="Git"
      description={tGit('nativeDescription')}
      wide={blank}
      actions={runsTeam && !blank && !connectionsQuery.isLoading && connect}
    >
      {content}
      {runsTeam && (
        <TeamGitProviderConnectDialog
          teamId={teamId}
          open={connecting}
          onOpenChange={setConnecting}
        />
      )}
    </SectionPageView>
  );
}
