'use client';

import { useIconHover } from '@animateicons/react';
import { Maximize2Icon } from '@animateicons/react/lucide/maximize-2-icon';
import { Minimize2Icon } from '@animateicons/react/lucide/minimize-2-icon';
import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import type { NoteBoardVisibility } from '@/lib/api/endpoints/noteBoards';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import NoteBoardAccessList from './NoteBoardAccessList';
import NoteBoardAccessPicker from './NoteBoardAccessPicker';
import NoteBoardApprovals from './NoteBoardApprovals';
import IconActionButton from '@/components/common/IconActionButton';
import { ACCESS_ICON } from '@/components/common/access/accessVisibility';

export default function NoteCanvasControls({
  projectKey,
  boardId,
  canEdit,
  visibility,
  ownerUserId,
  memberIds,
  canChangeVisibility,
  fullscreen,
  onAddNote,
  onSave,
  onChangeVisibility,
  onToggleFullscreen,
}: {
  projectKey: string;
  boardId: number;
  canEdit: boolean;
  visibility: NoteBoardVisibility;
  ownerUserId: string | null;
  memberIds: string[];
  canChangeVisibility: boolean;
  fullscreen: boolean;
  onAddNote: () => void;
  onSave: () => void;
  onChangeVisibility: (visibility: NoteBoardVisibility, memberIds?: string[]) => void;
  onToggleFullscreen: () => void;
}) {
  const t = useTranslations('notes');
  const fullscreenHover = useIconHover();
  const FullscreenIcon = fullscreen ? Minimize2Icon : Maximize2Icon;
  const VisibilityIcon = ACCESS_ICON[visibility];

  function renderAccess() {
    if (canChangeVisibility) {
      return (
        <NoteBoardAccessPicker
          projectKey={projectKey}
          visibility={visibility}
          memberIds={memberIds}
          onChange={onChangeVisibility}
        />
      );
    }
    if (visibility === 'restricted') {
      return <NoteBoardAccessList ownerUserId={ownerUserId} memberIds={memberIds} />;
    }
    // Nothing to list on a public or private board: the icon only reports the state.
    return (
      <Tooltip>
        <TooltipTrigger
          aria-label={t('boardAccess')}
          className="flex size-6 cursor-default items-center justify-center rounded text-muted-foreground"
        >
          <VisibilityIcon className="size-3.5" />
        </TooltipTrigger>
        <TooltipContent>{t(`visibilityHint.${visibility}`)}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <div className="absolute end-3 top-3 z-10 flex items-center gap-2">
      <NoteBoardApprovals projectKey={projectKey} boardId={boardId} onOpen={onSave} />
      {canEdit && (
        <IconActionButton icon={PlusIcon} variant="secondary" size="sm" onClick={onAddNote}>
          {t('addNote')}
        </IconActionButton>
      )}
      {renderAccess()}
      <Tooltip>
        <TooltipTrigger
          aria-label={fullscreen ? t('exitFullscreen') : t('fullscreen')}
          onClick={onToggleFullscreen}
          {...fullscreenHover.triggerProps}
          className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <FullscreenIcon ref={fullscreenHover.ref} size={14} />
        </TooltipTrigger>
        <TooltipContent>{fullscreen ? t('exitFullscreen') : t('fullscreen')}</TooltipContent>
      </Tooltip>
    </div>
  );
}
