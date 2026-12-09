'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import MattermostEventPicker from './MattermostEventPicker';
import { useEventLabel } from './useEventLabel';
import {
  useRemoveMattermostLink,
  useUpdateMattermostLink,
  type MattermostLink,
} from './useMattermost';

export default function MattermostLinkRow({
  workspaceId,
  link,
}: {
  workspaceId: number;
  link: MattermostLink;
}) {
  const t = useTranslations('zuna.mattermost');
  const label = useEventLabel();
  const update = useUpdateMattermostLink(workspaceId);
  const remove = useRemoveMattermostLink(workspaceId);
  const [editing, setEditing] = useState<MattermostLink['events'] | null>(null);

  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium" dir="auto">
          {link.projectName}
        </span>
        <span className="text-muted-foreground">→</span>
        <span dir="auto">{link.channelName}</span>
        <div className="ms-auto flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditing(editing ? null : link.events)}
          >
            {editing ? t('cancel') : t('editEvents')}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('unlink')}
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(link.id, { onSuccess: () => toast.success(t('unlinked')) })
            }
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      {editing ? (
        <div className="flex flex-col gap-3">
          <MattermostEventPicker idPrefix={`mm-${link.id}`} value={editing} onChange={setEditing} />
          <div>
            <Button
              size="sm"
              disabled={editing.length === 0 || update.isPending}
              onClick={() =>
                update.mutate(
                  { id: link.id, events: editing },
                  {
                    onSuccess: () => {
                      setEditing(null);
                      toast.success(t('saved'));
                    },
                  },
                )
              }
            >
              {t('save')}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{link.events.map(label).join(', ')}</p>
      )}
    </li>
  );
}
