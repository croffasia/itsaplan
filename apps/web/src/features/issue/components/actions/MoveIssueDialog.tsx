import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue } from '@/lib/api/endpoints/issues';
import { useIssueSubtreeQuery, useMoveIssue } from '@/services/issues.service';
import { useProjectQuery, useProjectsQuery } from '@/services/projects.service';
import { issuePath } from '@/utils/paths';
import { projectPlace } from '@/utils/dialogPlace';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import DialogPlaceName from '@/components/common/overlay/DialogPlaceName';
import IssueSubtaskTree from './IssueSubtaskTree';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const MATCHING = 'matching';

// Moves the issue, with its subtasks on every level, to another project of the same
// team and opens it under its new identifier, or hands it to `onMoved` where the screen
// stays (a board). `fixedTarget` is the project and column a board drop picked: the
// project is then shown, not asked.
export default function MoveIssueDialog({
  project,
  issue,
  fixedTarget,
  onMoved,
  onClose,
}: {
  project: ProjectDetail;
  issue: Issue;
  fixedTarget?: { ref: string; name: string; columnId?: number };
  onMoved?: (moved: Issue) => void;
  onClose: () => void;
}) {
  const t = useTranslations('issue.actions');
  const router = useRouter();
  const { data: projects } = useProjectsQuery();
  const targets = (projects ?? []).filter(
    (p) => p.teamId === project.project.teamId && p.id !== project.project.id && !p.archivedAt,
  );
  const [targetRef, setTargetRef] = useState(fixedTarget?.ref ?? null);
  const [column, setColumn] = useState(
    fixedTarget?.columnId != null ? String(fixedTarget.columnId) : MATCHING,
  );
  const { data: targetDetail } = useProjectQuery(targetRef);
  const target = targets.find((p) => p.ref === targetRef) ?? targetDetail?.project;
  const moveIssue = useMoveIssue(project.project.ref);
  const subtree = useIssueSubtreeQuery(project.project.ref, [issue.id]).data ?? [];

  return (
    <ConfirmDialog
      title={t('moveTitle')}
      scope={<DialogPlaceName {...projectPlace(project.project)} full />}
      confirmLabel={t('move')}
      confirmDisabled={!target}
      wide={subtree.length > 0}
      onConfirm={async () => {
        if (!target) return;
        const moved = await moveIssue.mutateAsync({
          id: issue.id,
          target,
          columnId: column === MATCHING ? undefined : Number(column),
        });
        onClose();
        if (onMoved) onMoved(moved);
        else router.push(issuePath(target.workspaceSlug, target.ref, moved.sequenceNumber));
      }}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        {t('moveDescription', { issue: issue.identifier })}{' '}
        {subtree.length > 0 && t('moveSubtasks', { count: subtree.length })}
      </p>
      {subtree.length > 0 && (
        <IssueSubtaskTree projectKey={project.project.ref} rootIds={[issue.id]} issues={subtree} />
      )}
      <div className="space-y-1.5">
        <Label>{t('moveProject')}</Label>
        {fixedTarget ? (
          <p className="text-sm">{fixedTarget.name}</p>
        ) : (
          <Select
            value={targetRef ?? ''}
            onValueChange={(ref) => {
              setTargetRef(ref);
              setColumn(MATCHING);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t('moveChooseProject')} />
            </SelectTrigger>
            <SelectContent>
              {targets.map((p) => (
                <SelectItem key={p.id} value={p.ref}>
                  {p.name} ({p.key})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <div className="space-y-1.5">
        <Label>{t('moveColumn')}</Label>
        <Select value={column} onValueChange={setColumn} disabled={!targetDetail}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={MATCHING}>{t('moveColumnMatching')}</SelectItem>
            {targetDetail?.columns.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-xs text-muted-foreground">{t('moveCarriedOver')}</p>
    </ConfirmDialog>
  );
}
