'use client';

import { useCallback, useEffect, useState } from 'react';
import { ClipboardPaste, Copy, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { PermissionResource } from '@/lib/api/endpoints/roles';
import type { IssueType } from '@/lib/api/endpoints/issueTypes';
import PageToolbar from '@/components/common/page/PageToolbar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { usePermissions } from '@/hooks/usePermissions';
import { useIsMac } from '@/context/useHotkeys';
import { formatCombo, pressedKey } from '@/utils/hotkeys';
import { useTransferErrorMessage } from '../../hooks/useTransferErrorMessage';
import { SettingsHeaderAddButton } from '../crud/SettingsHeaderAddButton';
import IssueTypesImportDialog from './IssueTypesImportDialog';
import {
  parseIssueTypesText,
  planIssueTypesImport,
  serializeIssueTypes,
  type PlannedIssueType,
} from '../../utils/issueTypesTransfer';

// The Issue types page header actions: a copy/paste menu (like States) and the primary
// "Add type" plus (which opens the inline add form in the list via onAdd).
export default function IssueTypesToolbar({
  projectKey,
  resource,
  types,
  onAdd,
}: {
  projectKey: string;
  resource: PermissionResource;
  types: IssueType[];
  onAdd: () => void;
}) {
  const t = useTranslations('settings.issueTypes');
  const tTransfer = useTranslations('settings.transfer');
  const transferError = useTransferErrorMessage();
  const { can } = usePermissions();
  const isMac = useIsMac();
  const [importing, setImporting] = useState<PlannedIssueType[] | null>(null);
  // A paste recolors matched types, which needs edit.
  const canPaste = can(resource, 'create') && can(resource, 'edit');

  const copyTypes = useCallback(async () => {
    if (types.length === 0) {
      toast.info(t('nothingToCopy'));
      return;
    }
    try {
      await navigator.clipboard.writeText(serializeIssueTypes(types));
      toast.success(t('copied', { count: types.length }));
    } catch {
      toast.error(tTransfer('copyFailed'));
    }
  }, [types, t, tTransfer]);

  const pasteTypes = useCallback(async () => {
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      toast.error(tTransfer('readFailed'));
      return;
    }
    try {
      const parsed = parseIssueTypesText(text);
      setImporting(planIssueTypesImport(parsed, types));
    } catch (err) {
      toast.error(transferError(err, t('parseFailed')));
    }
  }, [types, t, tTransfer, transferError]);

  // Cmd/Ctrl+C copies, Cmd/Ctrl+V pastes — but only on this page, not while typing,
  // and Cmd+C only when no text is selected (so an intentional text copy still works).
  useEffect(() => {
    if (!can(resource, 'create')) return;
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
      if (importing) return;
      if (key === 'c') {
        if ((window.getSelection()?.toString() ?? '') !== '') return;
        e.preventDefault();
        void copyTypes();
      } else if (canPaste) {
        e.preventDefault();
        void pasteTypes();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [resource, can, canPaste, importing, copyTypes, pasteTypes]);

  if (!can(resource, 'create')) return null;

  return (
    <>
      <PageToolbar
        more={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-foreground"
                aria-label={t('menu')}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => void copyTypes()} disabled={types.length === 0}>
                <Copy className="size-4" />
                {t('copy')}
                <DropdownMenuShortcut>{formatCombo('mod+c', isMac)}</DropdownMenuShortcut>
              </DropdownMenuItem>
              {canPaste && (
                <DropdownMenuItem onClick={() => void pasteTypes()}>
                  <ClipboardPaste className="size-4" />
                  {t('paste')}
                  <DropdownMenuShortcut>{formatCombo('mod+v', isMac)}</DropdownMenuShortcut>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        }
        create={<SettingsHeaderAddButton resource={resource} label={t('add')} onClick={onAdd} />}
      />

      {importing && (
        <IssueTypesImportDialog
          projectKey={projectKey}
          planned={importing}
          onClose={() => setImporting(null)}
        />
      )}
    </>
  );
}
