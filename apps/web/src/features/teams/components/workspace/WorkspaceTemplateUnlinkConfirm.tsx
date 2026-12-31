'use client';

import { useTranslations } from 'next-intl';
import { useUnlinkTemplatePublisher } from '@/services/projectTemplates.service';
import { Button } from '@/components/ui/button';

// Asks before the workspace forgets its gallery key, because the pages it published stay
// up and only that address can take them down.
export default function WorkspaceTemplateUnlinkConfirm({
  workspaceId,
  email,
  onDone,
}: {
  workspaceId: number;
  email: string;
  onDone: () => void;
}) {
  const t = useTranslations('teams.templates.publish');
  const unlink = useUnlinkTemplatePublisher(workspaceId);

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-destructive/10 px-3.5 py-3 text-[13px]">
      <div>
        <p className="font-medium">{t('unlinkConfirm')}</p>
        <p className="text-muted-foreground">{t('unlinkHint', { email })}</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t('keep')}
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={unlink.isPending}
          onClick={() => unlink.mutate(undefined, { onSuccess: onDone })}
        >
          {t('unlink')}
        </Button>
      </div>
    </div>
  );
}
