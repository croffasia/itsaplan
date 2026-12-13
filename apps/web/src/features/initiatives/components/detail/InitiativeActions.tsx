'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { homeInitiativesPath, initiativesPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useDeleteInitiative } from '@/services/initiatives.service';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import InitiativeDialog from '@/components/common/overlay/InitiativeDialog';

// The initiative's overflow menu. Deleting returns to the initiatives list it was opened from:
// the project's (`projectKey`), or the one under Home.
export default function InitiativeActions({
  initiative,
  projectKey,
}: {
  initiative: Initiative;
  projectKey: string | null;
}) {
  const t = useTranslations('initiatives');
  const tCommon = useTranslations('common');
  const del = useDeleteInitiative();
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const [editing, setEditing] = useState(false);

  const canEdit = initiative.editable;
  const canDelete = initiative.deletable;
  if (!canEdit && !canDelete) return null;

  const remove = async () => {
    await del.mutateAsync(initiative.id);
    router.push(projectKey ? initiativesPath(ws, projectKey) : homeInitiativesPath(ws));
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('options')}
            className="rounded p-0.5 text-muted-foreground/60 hover:text-foreground"
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canEdit && (
            <DropdownMenuItem onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              {tCommon('edit')}
            </DropdownMenuItem>
          )}
          {canEdit && canDelete && <DropdownMenuSeparator />}
          {canDelete && (
            <DropdownMenuItem variant="destructive" onClick={() => void remove()}>
              <Trash2 className="size-4" />
              {tCommon('delete')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {editing && (
        <InitiativeDialog
          projectKey={projectKey}
          initiative={initiative}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
