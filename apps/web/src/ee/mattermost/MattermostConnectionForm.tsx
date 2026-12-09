'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { UseMutationResult } from '@tanstack/react-query';

type ConnectionBody = { serverUrl: string; token?: string; matchByEmail: boolean };

// The server, the bot's token and the email matching, for a workspace or the instance. A
// stored token is kept when the field is left empty.
export default function MattermostConnectionForm({
  connection,
  connect,
  disconnect,
}: {
  connection: { serverUrl: string; matchByEmail: boolean } | null;
  connect: UseMutationResult<unknown, Error, ConnectionBody>;
  disconnect: UseMutationResult<void, Error, void>;
}) {
  const t = useTranslations('zuna.mattermost');
  const [serverUrl, setServerUrl] = useState(connection?.serverUrl ?? '');
  const [token, setToken] = useState('');
  const [matchByEmail, setMatchByEmail] = useState(connection?.matchByEmail ?? false);
  const ready = serverUrl.trim() !== '' && (connection !== null || token.trim() !== '');

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) return;
    connect.mutate(
      { serverUrl: serverUrl.trim(), token: token.trim() || undefined, matchByEmail },
      {
        onSuccess: () => {
          setToken('');
          toast.success(t('connected'));
        },
      },
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mm-server">{t('serverUrl')}</Label>
          <Input
            id="mm-server"
            type="url"
            dir="ltr"
            placeholder="https://chat.example.com"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mm-token">{t('token')}</Label>
          <Input
            id="mm-token"
            type="password"
            dir="ltr"
            autoComplete="off"
            placeholder={connection ? t('tokenKept') : ''}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t('tokenHint')}</p>
      <div className="flex items-start gap-3">
        <Switch id="mm-match" checked={matchByEmail} onCheckedChange={setMatchByEmail} />
        <div className="flex flex-col gap-0.5">
          <Label htmlFor="mm-match">{t('matchByEmail')}</Label>
          <p className="text-xs text-muted-foreground">{t('matchByEmailHint')}</p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={!ready || connect.isPending}>
          {connection ? t('save') : t('connect')}
        </Button>
        {connection && (
          <Button
            type="button"
            variant="outline"
            disabled={disconnect.isPending}
            onClick={() => {
              if (!window.confirm(t('disconnectConfirm'))) return;
              disconnect.mutate(undefined, { onSuccess: () => toast.success(t('disconnected')) });
            }}
          >
            {t('disconnect')}
          </Button>
        )}
      </div>
    </form>
  );
}
