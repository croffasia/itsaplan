'use client';

import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { TeamCreation, Workspace } from '@/lib/api/endpoints/workspaces';
import { useUpdateWorkspace } from '@/services/workspaces.service';
import SettingsSection from '@/components/common/page/SettingsSection';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const TEAM_CREATION: TeamCreation[] = ['owner', 'managers', 'members'];

export default function WorkspaceTeamCreationSection({ workspace }: { workspace: Workspace }) {
  const t = useTranslations('teams.workspace');
  const update = useUpdateWorkspace(workspace.id);
  const isOwner = workspace.role === 'owner';

  async function save(teamCreation: TeamCreation) {
    try {
      await update.mutateAsync({ teamCreation });
      toast.success(t('info.saved'));
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  return (
    <SettingsSection
      title={t('teamCreation.title')}
      description={isOwner ? t('teamCreation.description') : t('teamCreation.ownerOnly')}
      action={
        isOwner ? (
          <Select
            value={workspace.teamCreation}
            disabled={update.isPending}
            onValueChange={(value) => void save(value as TeamCreation)}
          >
            <SelectTrigger className="h-8 w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TEAM_CREATION.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`teamCreation.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="text-sm">{t(`teamCreation.${workspace.teamCreation}`)}</span>
        )
      }
    />
  );
}
