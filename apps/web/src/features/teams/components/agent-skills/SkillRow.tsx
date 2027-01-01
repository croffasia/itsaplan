import { useIconHover } from '@animateicons/react';
import { CopyIcon } from '@animateicons/react/lucide/copy-icon';
import { BookText, Eye, Pencil, Trash, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentSkill, SkillCopy } from '@/lib/api/endpoints/agentSkills';
import GithubIcon from '@/components/common/GithubIcon';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { SkillDeleteMenu } from './SkillDeleteMenu';

const SOURCE_ICON = { github: GithubIcon, upload: Upload, inline: BookText };

const CELL = 'px-3 py-3 align-middle whitespace-normal';

// One skill as a table row. A click on the row opens it, for reading where it cannot be edited.
export function SkillRow({
  skill,
  copyLabels,
  copies,
  canEdit,
  canDelete,
  onOpen,
  onDelete,
}: {
  skill: AgentSkill;
  // Where its copies are.
  copyLabels: string[];
  // The skill and its copies, to choose from on deletion.
  copies?: SkillCopy[];
  canEdit: boolean;
  canDelete: boolean;
  onOpen: () => void;
  onDelete: (copy?: SkillCopy) => void;
}) {
  const t = useTranslations('teams.skills');
  const { ref, triggerProps } = useIconHover();
  const SourceIcon = SOURCE_ICON[skill.source];
  const sourceLabel = t(`source.${skill.source}`);
  const refCount = skill.files.length;
  const deletable = copies?.filter((copy) => copy.deletable);

  return (
    <TableRow className="group/item cursor-pointer" onClick={onOpen} {...triggerProps}>
      <TableCell className={CELL}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <span title={sourceLabel} className="shrink-0 text-muted-foreground">
              <SourceIcon className="size-3.5" aria-hidden />
            </span>
            <span className="sr-only">{sourceLabel}</span>
            <span dir="auto" className="truncate">
              {skill.name}
            </span>
          </span>
          {refCount > 0 && (
            <span className="text-xs text-muted-foreground">
              {t('referenceCount', { count: refCount })}
            </span>
          )}
          {copyLabels.length > 0 && (
            <span className="flex items-start gap-1.5 text-xs text-warning">
              <CopyIcon ref={ref} size={14} className="mt-px shrink-0" />
              <span className="flex min-w-0 flex-col gap-0.5 wrap-anywhere">
                {copyLabels.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </span>
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className={CELL}>
        {skill.description ? (
          <p dir="auto" className="line-clamp-2 text-sm text-muted-foreground">
            {skill.description}
          </p>
        ) : (
          <span className="text-sm text-muted-foreground">{t('noDescription')}</span>
        )}
      </TableCell>
      <TableCell className="px-3 py-2 align-middle" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground hover:text-foreground"
            onClick={onOpen}
            aria-label={t(canEdit ? 'editLabel' : 'viewLabel', { name: skill.name })}
          >
            {canEdit ? <Pencil className="size-4" /> : <Eye className="size-4" />}
          </Button>
          {!!deletable?.length && (
            <SkillDeleteMenu name={skill.name} copies={deletable} onDelete={onDelete} />
          )}
          {!copies && canDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-destructive"
              onClick={() => onDelete()}
              aria-label={t('deleteLabel', { name: skill.name })}
            >
              <Trash className="size-4" />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
