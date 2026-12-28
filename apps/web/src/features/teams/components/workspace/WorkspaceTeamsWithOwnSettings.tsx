'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { WorkspaceNotificationSettings } from '@/lib/api/endpoints/notificationSettings';
import { useMoveNotificationSettings } from '@/services/workspaces.service';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { teamSectionPath } from '@/utils/paths';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Button } from '@/components/ui/button';

type TeamWithOwnSettings = WorkspaceNotificationSettings['teams'][number];

// The teams that do not follow the workspace yet. While the workspace saved nothing, it can
// take over the settings of one of them.
export default function WorkspaceTeamsWithOwnSettings({
  workspaceId,
  settings,
}: {
  workspaceId: number;
  settings: WorkspaceNotificationSettings;
}) {
  const t = useTranslations('teams.workspace.ownSettings');
  const workspaceSlug = useWorkspaceSlug();
  const move = useMoveNotificationSettings(workspaceId);
  const [moving, setMoving] = useState<TeamWithOwnSettings | null>(null);

  if (settings.teams.length === 0) return null;

  return (
    <SettingsSection title={t('title')} description={settings.saved ? t('hint') : t('hintUnsaved')}>
      <SettingsCard className="divide-y divide-border/60">
        {settings.teams.map((team) => (
          <div key={team.id} className="flex min-h-11 items-center gap-3 px-4 py-1 text-sm">
            <Link
              href={teamSectionPath(workspaceSlug, team.ref, 'notifications')}
              className="min-w-0 flex-1 truncate hover:text-muted-foreground"
              dir="auto"
            >
              {team.name}
            </Link>
            {!settings.saved && (
              <Button variant="ghost" size="sm" onClick={() => setMoving(team)}>
                {t('move')}
              </Button>
            )}
          </div>
        ))}
      </SettingsCard>
      {moving && (
        <ConfirmDialog
          title={t('moveTitle', { team: moving.name })}
          confirmLabel={t('move')}
          destructive={false}
          onClose={() => setMoving(null)}
          onConfirm={async () => {
            await move.mutateAsync(moving.id);
            toast.success(t('moved'));
            setMoving(null);
          }}
        >
          <p className="text-sm text-muted-foreground">{t('moveWarning')}</p>
        </ConfirmDialog>
      )}
    </SettingsSection>
  );
}
