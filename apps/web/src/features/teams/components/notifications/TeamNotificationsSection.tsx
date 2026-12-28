'use client';

import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { useNotificationSettingsQuery } from '@/services/teams.service';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import TeamNotificationProviders from './TeamNotificationProviders';
import TeamOwnSettingsNotice from './TeamOwnSettingsNotice';

// The email provider and Telegram bot of a team that still has its own. Any other team
// follows its workspace, and its menu leaves the section out. Only the team owner reads or
// changes them, so anyone else gets a notice instead.
export default function TeamNotificationsSection({ team }: { team: Team }) {
  const t = useTranslations('teams');
  const canManage = team.role === 'owner';
  const own = team.ownNotificationSettings;
  const { data } = useNotificationSettingsQuery(canManage && own ? team.id : null);

  function renderBody() {
    if (!own)
      return <p className="text-sm text-muted-foreground">{t('notifications.followsWorkspace')}</p>;
    if (!canManage)
      return <p className="text-sm text-muted-foreground">{t('notifications.ownerOnly')}</p>;
    if (!data) return <ListSkeleton rows={3} rowClassName="h-12" />;
    return (
      <>
        <TeamOwnSettingsNotice team={team} />
        <TeamNotificationProviders teamId={team.id} settings={data} />
      </>
    );
  }

  return (
    <SectionPageView
      title={t('sections.notifications.title')}
      description={t('sections.notifications.description')}
    >
      {renderBody()}
    </SectionPageView>
  );
}
