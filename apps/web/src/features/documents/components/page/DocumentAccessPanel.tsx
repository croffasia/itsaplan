'use client';

import { useState } from 'react';
import { CornerDownRight, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type {
  DocumentVisibility,
  ProjectDocument,
  ProjectDocumentSummary,
} from '@/lib/api/endpoints/documents';
import { copyText } from '@/utils/clipboard';
import { shareUrl } from '@/utils/paths';
import { useDocumentsQuery } from '@/services/documents.service';
import { Button } from '@/components/ui/button';
import DocumentAccessOptions from './DocumentAccessOptions';
import DocumentAccessReadOnly from './DocumentAccessReadOnly';
import DocumentAccessSection from './DocumentAccessSection';
import DocumentPublicLink from './DocumentPublicLink';
import {
  useDisableDocumentShare,
  useDisableDocumentShares,
  useEnableDocumentShare,
  useSharedDocumentIds,
} from '../../services/documents.service';
import { useDocumentLinks } from '../../context/documentLinks';
import { documentSubpages } from '../../utils/documentMove';

export default function DocumentAccessPanel({
  spaceKey,
  document,
  ancestors,
  hasSubpages,
  canChange,
  canShare,
  sharingEnabled,
  disabled,
  onClose,
  onChange,
}: {
  spaceKey: string;
  document: ProjectDocument;
  ancestors: ProjectDocumentSummary[];
  hasSubpages: boolean;
  canChange: boolean;
  canShare: boolean;
  sharingEnabled: boolean;
  disabled: boolean;
  onClose: () => void;
  onChange: (isPrivate: boolean, memberIds?: string[]) => void;
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();
  const enable = useEnableDocumentShare(spaceKey, document.id);
  const disable = useDisableDocumentShare(spaceKey, document.id);
  const disableLinks = useDisableDocumentShares(spaceKey, document.id);
  const busy = disabled || enable.isPending || disable.isPending || disableLinks.isPending;
  const tShare = useTranslations('common.share');
  // "Specific people" changes the audience only after the owner adds someone.
  const [draft, setDraft] = useState<DocumentVisibility | null>(null);
  // A change that revokes public links, until the owner confirms it.
  const [pending, setPending] = useState<DocumentVisibility | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const mode = draft ?? document.visibility;
  // A subpage of a private page takes its access, so its own cannot be changed.
  const parent = ancestors.at(-1);
  const inheritedFrom = parent?.id === document.parentId && parent.isPrivate ? parent : null;
  const editable = canChange && !inheritedFrom && !document.accessFromParent;
  // Closing a page closes its subpages too, which revokes their public links.
  const shares = useSharedDocumentIds(spaceKey, hasSubpages);
  const sharedIds = shares.data;
  const pagesQuery = useDocumentsQuery(spaceKey);
  const pages = pagesQuery.data ?? [];
  const linkedSubpages = documentSubpages(document.id, pages).filter((page) =>
    sharedIds?.has(page.id),
  );
  const subpageLinks = linkedSubpages.length > 0;

  function apply(next: DocumentVisibility) {
    setPending(null);
    if (next === 'restricted') {
      setDraft('restricted');
      setPickerOpen(true);
      return;
    }
    setDraft(null);
    setPickerOpen(false);
    if (next === document.visibility) return;
    // A page open to everyone who reads its space keeps no members; the API clears them.
    if (next === 'public') onChange(false);
    else onChange(true, []);
  }

  function confirm() {
    if (!pending) return;
    // Private is saved immediately and revokes the links in the same operation.
    // Picking people is a draft, so honor the confirmed revocation first.
    if (pending === 'restricted') {
      const ids = linkedSubpages.map((page) => page.id);
      if (document.shareToken !== null) ids.unshift(document.id);
      disableLinks.mutate(ids, { onSuccess: () => apply('restricted') });
      return;
    }
    apply(pending);
  }

  function pick(next: DocumentVisibility) {
    if (next === mode) return;
    if (next !== 'public' && (document.shareToken !== null || subpageLinks)) setPending(next);
    else apply(next);
  }

  async function copyLink() {
    if (await copyText(shareUrl(links.shared(spaceKey, document.id))))
      toast.success(t('access.linkCopied'));
    else toast.error(tShare('copyFailed'));
  }

  return (
    <div className="divide-y">
      <DocumentAccessSection label={t('access.whoCanOpen')}>
        {editable ? (
          <DocumentAccessOptions
            spaceKey={spaceKey}
            documentId={document.id}
            memberIds={document.memberIds}
            mode={mode}
            pending={pending}
            ownLink={document.shareToken !== null}
            subpageLinks={subpageLinks}
            disabled={busy || shares.isLoading || (hasSubpages && pagesQuery.isLoading)}
            pickerOpen={pickerOpen}
            onPickerOpenChange={setPickerOpen}
            onPick={pick}
            onConfirm={confirm}
            onCancel={() => setPending(null)}
            onMembersChange={(memberIds) => {
              // Removing the last person makes the page private; the picker stays open.
              setDraft('restricted');
              onChange(true, memberIds);
            }}
          />
        ) : (
          <DocumentAccessReadOnly
            spaceKey={spaceKey}
            document={document}
            inheritedFrom={inheritedFrom}
            onClose={onClose}
          />
        )}
        {editable && hasSubpages && (
          <p className="mt-2.5 flex items-center gap-2 text-[13px] leading-[1.45] text-muted-foreground">
            <CornerDownRight className="size-3.5 shrink-0 rtl:-scale-x-100" />
            {t('access.subpagesFollow')}
          </p>
        )}
      </DocumentAccessSection>
      {canShare && (
        <DocumentPublicLink
          spaceKey={spaceKey}
          document={document}
          ancestors={ancestors}
          sharingEnabled={sharingEnabled}
          projectPagesOnly={mode !== 'public'}
          enable={enable}
          disable={disable}
          busy={busy || pending !== null}
          onClose={onClose}
        />
      )}
      <div className="px-2.5 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-[13px] text-muted-foreground"
          onClick={() => void copyLink()}
        >
          <Link2 />
          {t('copyLink')}
        </Button>
      </div>
    </div>
  );
}
