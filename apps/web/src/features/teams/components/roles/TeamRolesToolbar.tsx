'use client';

import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import { ClipboardPaste, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { PermissionCatalog, Role } from '@/lib/api/endpoints/roles';
import { useIsMac } from '@/context/useHotkeys';
import { formatCombo, pressedKey } from '@/utils/hotkeys';
import RolesImportDialog from './RolesImportDialog';
import { useClipboardHasRoles } from '../../hooks/useClipboardHasRoles';
import {
  parseRolesText,
  planRolesImport,
  serializeRoles,
  type PlannedRole,
} from '../../utils/rolesTransfer';
import { copyText } from '@/utils/clipboard';

// The header of the team panel's roles section: the search, create a role, and copy or
// paste the team's roles through the clipboard (with Cmd/Ctrl+C/V shortcuts). Only
// rendered for the team owner, who is the one who manages roles.
export default function TeamRolesToolbar({
  teamId,
  search,
  roles,
  catalog,
  canCreate,
  onCreate,
}: {
  teamId: number;
  search: ComponentProps<typeof PageToolbar>['search'];
  roles: Role[];
  catalog: PermissionCatalog | null;
  canCreate: boolean;
  onCreate: () => void;
}) {
  const t = useTranslations('teams.roles');
  const isMac = useIsMac();
  const [importing, setImporting] = useState<PlannedRole[] | null>(null);
  const { hasRoles: clipboardHasRoles, recheck } = useClipboardHasRoles();

  const customRoleCount = roles.filter((r) => !r.system).length;

  // Copies the team's own roles to the clipboard as JSON.
  const copyRoles = useCallback(async () => {
    if (customRoleCount === 0) {
      toast.info(t('nothingToCopy'));
      return;
    }
    if (await copyText(serializeRoles(roles))) {
      toast.success(t('copiedRoles', { count: customRoleCount }));
      recheck();
    } else {
      toast.error(t('copyFailed'));
    }
  }, [roles, customRoleCount, t, recheck]);

  // Reads roles from the clipboard, then opens the confirmation dialog.
  const pasteRoles = useCallback(async () => {
    if (!catalog) return;
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      toast.error(t('readFailed'));
      return;
    }
    try {
      const parsed = parseRolesText(text, catalog);
      setImporting(planRolesImport(parsed, roles, catalog));
    } catch (err) {
      // parseRolesText rejects with the key of the reason it refused; anything else
      // reaching here has no key of its own.
      const key = (err instanceof Error ? `transferErrors.${err.message}` : '') as Parameters<
        typeof t.has
      >[0];
      toast.error(t.has(key) ? t(key) : t('parseFailed'));
    }
  }, [catalog, roles, t]);

  // Cmd/Ctrl+C copies, Cmd/Ctrl+V pastes — but only while the team panel is open, not
  // while typing, not while a dialog or the role editor is open, and Cmd+C only when
  // no text is selected (so an intentional text copy still works).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = pressedKey(e);
      if (key !== 'c' && key !== 'v') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return;
      if (document.querySelector('[data-role-editor], [role="dialog"]')) return;
      if (key === 'c') {
        if ((window.getSelection()?.toString() ?? '') !== '') return;
        e.preventDefault();
        void copyRoles();
      } else {
        e.preventDefault();
        void pasteRoles();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [copyRoles, pasteRoles]);

  return (
    <>
      <PageToolbar
        search={search}
        more={
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={t('copyRoles')}
                  disabled={customRoleCount === 0}
                  onClick={() => void copyRoles()}
                >
                  <Copy className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {t('copyRoles')}{' '}
                <span className="text-muted-foreground">{formatCombo('mod+c', isMac)}</span>
              </TooltipContent>
            </Tooltip>

            {catalog && clipboardHasRoles && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-foreground"
                    aria-label={t('pasteRoles')}
                    onClick={() => void pasteRoles()}
                  >
                    <ClipboardPaste className="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {t('pasteRoles')}{' '}
                  <span className="text-muted-foreground">{formatCombo('mod+v', isMac)}</span>
                </TooltipContent>
              </Tooltip>
            )}
          </>
        }
        create={<PageCreateButton label={t('newRole')} disabled={!canCreate} onClick={onCreate} />}
      />

      {importing && (
        <RolesImportDialog teamId={teamId} planned={importing} onClose={() => setImporting(null)} />
      )}
    </>
  );
}
