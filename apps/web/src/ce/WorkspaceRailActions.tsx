'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import UpgradeToProButton from '@/components/common/UpgradeToProButton';
import { useSession } from '@/lib/auth-client';
import { workspaceRowClass, workspaceTileClass } from '@/components/layout/utils/workspaceTile';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// Below the workspaces of a rail of tiles or of a list of rows. A self-hosted instance
// gives more workspaces only with a license, which its owner holds, so the button is the
// owner's and says where they are available; the hosted build creates a workspace instead.
export default function WorkspaceRailActions({ variant = 'tile' }: { variant?: 'tile' | 'row' }) {
  const t = useTranslations('teams.workspace');
  const { data: session } = useSession();
  // The session is read after mount, so the first client render matches the server's.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || session?.user.role !== 'god') return null;

  return (
    <Popover>
      {variant === 'row' ? (
        <PopoverTrigger asChild>
          <Button variant="ghost" className={`${workspaceRowClass} text-muted-foreground`}>
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-md border border-dashed"
            >
              <Plus className="size-3.5" />
            </span>
            {t('create')}
          </Button>
        </PopoverTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <button type="button" aria-label={t('create')} className={workspaceTileClass(false)}>
                <Plus className="size-4" />
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">{t('create')}</TooltipContent>
        </Tooltip>
      )}
      <PopoverContent
        side={variant === 'row' ? 'bottom' : 'right'}
        align="start"
        className="w-64 text-sm"
      >
        <p className="font-medium">{t('createUnavailableTitle')}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t('createUnavailableHint')}</p>
        <UpgradeToProButton feature="workspaces" className="mt-3" />
      </PopoverContent>
    </Popover>
  );
}
