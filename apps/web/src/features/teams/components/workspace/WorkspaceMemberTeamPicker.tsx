'use client';

import { useState } from 'react';
import { ArrowRightLeft, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceMember } from '@/lib/api/endpoints/workspaces';
import { useAddWorkspaceMemberTeam } from '@/services/workspaces.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import TeamPickMenu from '@/components/common/TeamPickMenu';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export default function WorkspaceMemberTeamPicker({
  workspaceId,
  member,
  teams,
  source,
}: {
  workspaceId: number;
  member: WorkspaceMember;
  teams: Team[];
  source?: Team;
}) {
  const t = useTranslations('teams.workspace.members');
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState<number | null>(null);
  const target = teams.find((team) => team.id === targetId);
  const save = useAddWorkspaceMemberTeam(workspaceId);
  const name = member.name || member.email;
  const label = source ? t('move') : t('add');

  function pick(teamId: number) {
    setOpen(false);
    if (source) {
      setTargetId(teamId);
      return;
    }
    const target = teams.find((team) => team.id === teamId);
    if (target) {
      save.mutate(
        { userId: member.userId, teamId },
        { onSuccess: () => toast.success(t('added', { name, team: target.name })) },
      );
    }
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            size="sm"
            className="h-auto min-h-8 max-w-full whitespace-normal"
            variant={source ? 'ghost' : 'outline'}
            disabled={save.isPending}
          >
            {source ? <ArrowRightLeft /> : <Plus />}
            {label}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-0">
          <TeamPickMenu teams={teams} heading={label} onPick={pick} />
        </PopoverContent>
      </Popover>
      {source && target && (
        <ConfirmDialog
          title={t('moveTitle', { name, team: target.name })}
          confirmLabel={t('confirmMove')}
          onClose={() => setTargetId(null)}
          onConfirm={async () => {
            await save.mutateAsync({
              userId: member.userId,
              teamId: target.id,
              fromTeamId: source.id,
            });
            setTargetId(null);
            toast.success(t('moved', { name, team: target.name }));
          }}
        >
          <p className="text-sm text-muted-foreground">
            {t('moveDescription', { source: source.name, team: target.name })}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
