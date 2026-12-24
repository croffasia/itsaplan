'use client';

import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { useRemoveNotificationSettings } from '@/services/teams.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export default function TeamOwnSettingsNotice({ team }: { team: Team }) {
  const t = useTranslations('teams.notifications.leaving');
  const remove = useRemoveNotificationSettings(team);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Alert className="mb-6 border-warning/35 bg-warning/10 [&>svg]:text-warning">
        <TriangleAlert />
        <AlertTitle>{t('title')}</AlertTitle>
        <AlertDescription>
          <p>{t('description')}</p>
          <Button size="sm" className="mt-2" onClick={() => setConfirming(true)}>
            {t('switch')}
          </Button>
        </AlertDescription>
      </Alert>
      {confirming && (
        <ConfirmDialog
          title={t('switchTitle')}
          confirmLabel={t('switch')}
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            await remove.mutateAsync();
            toast.success(t('switched'));
          }}
        >
          <p className="text-sm text-muted-foreground">{t('switchWarning')}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
