'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useConnectMattermost, type MattermostSettings } from './useMattermost';

// The system admin's token that makes the agents' bots. The owner sets or removes it.
export default function MattermostAdminToken({
  workspaceId,
  connection,
}: {
  workspaceId: number;
  connection: NonNullable<MattermostSettings['connection']>;
}) {
  const t = useTranslations('zuna.mattermost');
  const connect = useConnectMattermost(workspaceId);
  const [token, setToken] = useState('');

  function save(adminToken: string | null, done: string) {
    connect.mutate(
      { serverUrl: connection.serverUrl, matchByEmail: connection.matchByEmail, adminToken },
      {
        onSuccess: () => {
          setToken('');
          toast.success(done);
        },
      },
    );
  }

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (token.trim()) save(token.trim(), t('adminSaved'));
      }}
    >
      <Label htmlFor="mm-admin-token">{t('adminToken')}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="mm-admin-token"
          type="password"
          dir="ltr"
          autoComplete="off"
          className="min-w-0 flex-1"
          placeholder={
            connection.adminUsername
              ? t('adminTokenKept', { user: `@${connection.adminUsername}` })
              : ''
          }
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <Button type="submit" disabled={!token.trim() || connect.isPending}>
          {t('save')}
        </Button>
        {connection.adminUsername && (
          <Button
            type="button"
            variant="outline"
            disabled={connect.isPending}
            onClick={() => save(null, t('adminRemoved'))}
          >
            {t('adminRemove')}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t('adminTokenHint')}</p>
    </form>
  );
}
