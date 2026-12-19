import { type MouseEvent, useCallback, useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import { useTranslations } from 'next-intl';
import type { SharedDocumentBundle } from '@/lib/api/endpoints/share';
import { rewriteSharedLinks, sharedPageOf } from '../../utils/sharedLinks';
import DocumentReadView from '../DocumentReadView';
import DocumentShareIssues from './DocumentShareIssues';

// One page of a shared document, read only, with the work items it names. A link to another
// page of the share opens it in place.
export default function DocumentShareArticle({
  token,
  shared,
  onOpen,
  onOpenIssue,
}: {
  token: string;
  shared: SharedDocumentBundle;
  onOpen: (pageId: number | null) => void;
  onOpenIssue: (issueId: number) => void;
}) {
  const t = useTranslations('documents');
  const { document, pages } = shared;
  const lockedTitle = t('lockedLink');
  const pageIds = useMemo(() => new Set(pages.map((page) => page.id)), [pages]);
  const rootId = pages[0].id;

  const onReady = useCallback(
    (editor: Editor | null) => {
      if (!editor) return;
      const share = { token, origin: window.location.origin, rootId, pageIds };
      rewriteSharedLinks(editor, share, lockedTitle);
    },
    [token, rootId, pageIds, lockedTitle],
  );

  const onClick = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    // An issue chip opens its issue through the IssueRef extension.
    const link = (event.target as Element).closest?.('a[href]:not(.issue-ref)');
    if (!(link instanceof HTMLAnchorElement)) return;
    const pageId = sharedPageOf(link.href, window.location.origin, token);
    if (pageId === undefined) return;
    event.preventDefault();
    onOpen(pageId);
  };

  return (
    <article onClick={onClick} className="min-w-0 pb-40">
      <DocumentReadView document={document} onReady={onReady}>
        <DocumentShareIssues
          projectKey={shared.space.key ?? ''}
          issues={shared.issues}
          onOpen={onOpenIssue}
        />
      </DocumentReadView>
    </article>
  );
}
