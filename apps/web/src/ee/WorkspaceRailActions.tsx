'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { WorkspaceRailActions as CoreWorkspaceRailActions } from '@/ce';
import { workspaceRowClass, workspaceTileClass } from '@/components/layout/utils/workspaceTile';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import NewWorkspaceModal from './NewWorkspaceModal';
import proEdition from './proEdition';

// Below the workspaces of a rail of tiles or of a list of rows. With the edition on it
// creates a workspace; the api refuses one the instance does not allow the caller.
export default function WorkspaceRailActions({ variant = 'tile' }: { variant?: 'tile' | 'row' }) {
  const t = useTranslations('teams.workspace');
  const [open, setOpen] = useState(false);
  if (!proEdition) return <CoreWorkspaceRailActions variant={variant} />;

  return (
    <>
      {variant === 'row' ? (
        <Button
          variant="ghost"
          className={`${workspaceRowClass} text-muted-foreground`}
          onClick={() => setOpen(true)}
        >
          <span
            aria-hidden
            className="flex size-6 shrink-0 items-center justify-center rounded-md border border-dashed"
          >
            <Plus className="size-3.5" />
          </span>
          {t('create')}
        </Button>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={t('create')}
              className={workspaceTileClass(false)}
              onClick={() => setOpen(true)}
            >
              <Plus className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{t('create')}</TooltipContent>
        </Tooltip>
      )}
      {open && <NewWorkspaceModal onClose={() => setOpen(false)} />}
    </>
  );
}
