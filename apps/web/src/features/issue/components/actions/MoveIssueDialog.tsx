import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { Column } from '@/lib/api/endpoints/columns';
import type { Project, ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue } from '@/lib/api/endpoints/issues';
import { useIssueSubtreeQuery, useMoveIssue } from '@/services/issues.service';
import { useProjectQuery, useProjectsQuery } from '@/services/projects.service';
import { sameColumn } from '@/utils/mergedProjects';
import { issuePath } from '@/utils/paths';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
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
// team and opens it under its new identifier. `drop` is a card dropped on the All
// projects board: the projects it can go to, the first one chosen, and the column it
// was dropped on picked there. The board then stays open.
export default function MoveIssueDialog({
  project,
  issue,
  drop,
  onClose,
}: {
  project: ProjectDetail;
  issue: Issue;
  drop?: { targets: Project[]; column: Column | null };
  onClose: () => void;
}) {
  const t = useTranslations('issue.actions');
  const router = useRouter();
  const { data: projects } = useProjectsQuery();
  const targets =
    drop?.targets ??
    (projects ?? []).filter(
      (p) => p.teamId === project.project.teamId && p.id !== project.project.id && !p.archivedAt,
    );
  const [targetRef, setTargetRef] = useState<string | null>(drop?.targets[0]?.ref ?? null);
  // Null until the person picks one: the dropped column, else the matching one.
  const [picked, setPicked] = useState<string | null>(null);
  const target = targets.find((p) => p.ref === targetRef);
  const { data: targetDetail } = useProjectQuery(targetRef);
  const droppedOn = drop?.column;
  const dropped = droppedOn && targetDetail?.columns.find((c) => sameColumn(c, droppedOn));
  const column = picked ?? (dropped ? String(dropped.id) : MATCHING);
  const moveIssue = useMoveIssue(project.project.ref);
  const subtree = useIssueSubtreeQuery(project.project.ref, [issue.id]).data ?? [];

  return (
    <ConfirmDialog
      title={t('moveTitle')}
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
        if (!drop) router.push(issuePath(target.ref, moved.sequenceNumber));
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
        <Select
          value={targetRef ?? ''}
          onValueChange={(ref) => {
            setTargetRef(ref);
            setPicked(null);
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
      </div>
      <div className="space-y-1.5">
        <Label>{t('moveColumn')}</Label>
        <Select value={column} onValueChange={setPicked} disabled={!targetDetail}>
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
