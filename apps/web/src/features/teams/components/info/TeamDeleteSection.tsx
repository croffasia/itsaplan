'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { manageTeamsPath } from '@/utils/paths';
import { useDeleteTeam } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Button } from '@/components/ui/button';

// A team with projects or AI agents is kept until they are gone. Its Docs pages go with it only
// when the workspace's owner deletes it: a private page is seen by its author alone.
export default function TeamDeleteSection({ team }: { team: Team }) {
  const t = useTranslations('teams.info.delete');
  const router = useRouter();
  const remove = useDeleteTeam();
  const workspaces = useWorkspacesQuery().data;
  const [deleting, setDeleting] = useState(false);
  const ownsWorkspace =
    workspaces?.find((workspace) => workspace.id === team.workspaceId)?.role === 'owner';
  let reason: 'blocked' | 'blockedPages' | null = null;
  if (team.projectCount > 0 || team.agentCount > 0) reason = 'blocked';
  else if (team.pageCount > 0 && !ownsWorkspace) reason = 'blockedPages';
  const blocked = reason !== null;

  return (
    <>
      <SettingsSection
        title={t('action')}
        description={t(reason ?? 'hint')}
        action={
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-destructive hover:text-destructive"
            disabled={blocked}
            onClick={() => setDeleting(true)}
          >
            {t('action')}
          </Button>
        }
      />

      {deleting && (
        <ConfirmDialog
          title={t('title', { name: team.name })}
          confirmLabel={t('action')}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await remove.mutateAsync(team.id);
            toast.success(t('deleted'));
            router.replace(manageTeamsPath());
          }}
        >
          <p className="text-sm text-muted-foreground">
            {t.rich('description', {
              name: team.name,
              strong: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
            })}
          </p>
          {team.pageCount > 0 && (
            <p className="text-sm text-foreground">
              {t('pagesDeleted', { count: team.pageCount })}
              {team.privatePageCount > 0 &&
                ` ${t('pagesPrivate', { count: team.privatePageCount })}`}
            </p>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
