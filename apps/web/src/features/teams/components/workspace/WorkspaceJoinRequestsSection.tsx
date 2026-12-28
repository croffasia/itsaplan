'use client';

import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type {
  JoinRequestResponders,
  Workspace,
  WorkspacePatch,
} from '@/lib/api/endpoints/workspaces';
import { useUpdateWorkspace, useWorkspaceManagersQuery } from '@/services/workspaces.service';
import Avatar from '@/components/common/Avatar';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsRow from '@/components/common/page/SettingsRow';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const RESPONDERS: JoinRequestResponders[] = ['owner', 'managers', 'chosen'];

export default function WorkspaceJoinRequestsSection({ workspace }: { workspace: Workspace }) {
  const t = useTranslations('teams.workspace.joinRequests');
  const tRoles = useTranslations('teams.workspace.roles');
  const update = useUpdateWorkspace(workspace.id);
  const managers = useWorkspaceManagersQuery(workspace.id).data ?? [];
  const isOwner = workspace.role === 'owner';
  const chosen = workspace.joinRequestResponders === 'chosen';
  const picked = managers.filter((one) => one.answersJoinRequests).map((one) => one.userId);

  async function save(patch: WorkspacePatch) {
    try {
      await update.mutateAsync(patch);
      toast.success(t('saved'));
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  return (
    <SettingsSection title={t('title')} description={t('description')}>
      <SettingsCard className="divide-y divide-border/60">
        <SettingsRow
          title={t('who')}
          description={isOwner ? t('whoHint') : t('ownerOnly')}
          note={chosen && picked.length === 0 ? t('noneChosen') : undefined}
          control={
            isOwner ? (
              <Select
                value={workspace.joinRequestResponders}
                disabled={update.isPending}
                onValueChange={(value) =>
                  void save({ joinRequestResponders: value as JoinRequestResponders })
                }
              >
                <SelectTrigger className="h-8 w-56 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESPONDERS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="shrink-0 text-sm">{t(workspace.joinRequestResponders)}</span>
            )
          }
        />
        {chosen &&
          managers.map((manager) => {
            const person = (
              <>
                <Avatar name={manager.name} image={manager.image} />
                <span className="truncate">{manager.name}</span>
                {manager.role === 'owner' && (
                  <span className="text-muted-foreground">{tRoles('owner')}</span>
                )}
              </>
            );
            return isOwner ? (
              <label key={manager.userId} className="flex items-center gap-3 p-4 text-sm">
                <Checkbox
                  checked={manager.answersJoinRequests}
                  disabled={update.isPending}
                  onCheckedChange={(checked) =>
                    void save({
                      joinRequestResponderIds: checked
                        ? [...picked, manager.userId]
                        : picked.filter((id) => id !== manager.userId),
                    })
                  }
                />
                {person}
              </label>
            ) : (
              <OnOffStatus key={manager.userId} on={manager.answersJoinRequests} className="p-4">
                {person}
              </OnOffStatus>
            );
          })}
      </SettingsCard>
    </SettingsSection>
  );
}
