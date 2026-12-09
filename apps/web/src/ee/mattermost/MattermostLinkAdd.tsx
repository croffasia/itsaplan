'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import MattermostEventPicker from './MattermostEventPicker';
import {
  DEFAULT_EVENTS,
  useAddMattermostLink,
  useMattermostChannels,
  type MattermostSettings,
} from './useMattermost';

// Picks a project, one of the channels the bot is in, and the events it is sent.
export default function MattermostLinkAdd({
  workspaceId,
  projects,
}: {
  workspaceId: number;
  projects: MattermostSettings['projects'];
}) {
  const t = useTranslations('zuna.mattermost');
  const channels = useMattermostChannels(workspaceId, true);
  const add = useAddMattermostLink(workspaceId);
  const [projectId, setProjectId] = useState('');
  const [channelId, setChannelId] = useState('');
  const [events, setEvents] = useState(DEFAULT_EVENTS);
  const ready = projectId !== '' && channelId !== '' && events.length > 0;

  function submit() {
    if (!ready) return;
    add.mutate(
      { projectId: Number(projectId), channelId, events },
      {
        onSuccess: () => {
          setProjectId('');
          setChannelId('');
          setEvents(DEFAULT_EVENTS);
          toast.success(t('linked'));
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-wrap gap-2">
        <Select value={projectId} onValueChange={setProjectId}>
          <SelectTrigger aria-label={t('project')} className="w-64">
            <SelectValue placeholder={t('project')} />
          </SelectTrigger>
          <SelectContent>
            {projects.map((project) => (
              <SelectItem key={project.id} value={String(project.id)}>
                {project.name} · {project.teamName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={channelId} onValueChange={setChannelId}>
          <SelectTrigger aria-label={t('channel')} className="w-64">
            <SelectValue placeholder={t('channel')} />
          </SelectTrigger>
          <SelectContent>
            {(channels.data ?? []).map((channel) => (
              <SelectItem key={channel.id} value={channel.id}>
                {channel.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {channels.data?.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('noChannels')}</p>
      )}
      <MattermostEventPicker idPrefix="mm-new" value={events} onChange={setEvents} />
      <div>
        <Button variant="outline" disabled={!ready || add.isPending} onClick={submit}>
          <Plus />
          {t('link')}
        </Button>
      </div>
    </div>
  );
}
