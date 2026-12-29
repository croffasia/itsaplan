import { useTranslations } from 'next-intl';
import type { SkillCopy, SkillLibrary, SkillListItem } from '@/lib/api/endpoints/agentSkills';
import { useDeleteSkill } from '@/services/agentSkills.service';
import { useTeam } from '@/services/teams.service';
import { emphasis } from '@/utils/emphasis';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import DialogPlaceName from '@/components/common/overlay/DialogPlaceName';
import SkillWorkspaceName from './SkillWorkspaceName';

// Confirms deleting a skill. With `copy`, one of the skill's copies is deleted, and the text says
// which one and what its agents get after that.
export function SkillDeleteDialog({
  library,
  skill,
  copy,
  onClose,
}: {
  library: SkillLibrary;
  skill: SkillListItem;
  copy?: SkillCopy;
  onClose: () => void;
}) {
  const t = useTranslations('teams.skills');
  const deleteSkill = useDeleteSkill(library);
  const team = useTeam(copy?.teamId ?? 0);
  const { id, name } = copy ?? skill;
  let message = t.rich('deleteMessage', { name, ...emphasis });
  if (copy?.teamName != null) {
    message = t.rich('deleteTeamCopy', { name, team: copy.teamName, ...emphasis });
  } else if (copy) {
    message = t.rich('deleteWorkspaceCopy', { name, ...emphasis });
  }

  const others = skill.copies.filter((other) => other.id !== skill.id);
  const textDiffers =
    copy?.id === skill.id
      ? others.every((other) => !other.sameContent)
      : copy?.sameContent === false;

  // The workspace's page has no team to name in the header, so a team's copy brings its own.
  let scope;
  if ('workspaceId' in library) scope = <SkillWorkspaceName workspaceId={library.workspaceId} />;
  else if (team) scope = <DialogPlaceName team={team} />;

  return (
    <ConfirmDialog
      title={t('delete')}
      scope={scope}
      confirmLabel={t('delete')}
      onConfirm={async () => {
        await deleteSkill.mutateAsync(id);
        onClose();
      }}
      onClose={onClose}
    >
      <div className="text-sm text-muted-foreground">{message}</div>
      {textDiffers && <p className="text-sm text-warning">{t('textDiffers')}</p>}
      {!!copy?.movedAgents && (
        <p className="text-sm text-muted-foreground">
          {t('movedAgents', { count: copy.movedAgents })}
        </p>
      )}
      {!!copy?.changedAgents && (
        <p className="text-sm text-warning">{t('changedAgents', { count: copy.changedAgents })}</p>
      )}
      {!!copy?.losingAgents && (
        <p className="text-sm text-warning">{t('losingAgents', { count: copy.losingAgents })}</p>
      )}
    </ConfirmDialog>
  );
}
