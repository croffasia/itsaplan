'use client';

import { useMemo, useRef, useState } from 'react';
import { diffDocuments } from '@repo/editor';
import { useTranslations } from 'next-intl';
import type { DocumentComparison } from '@/lib/api/endpoints/documents';
import DocumentChangesBlocks from './DocumentChangesBlocks';
import DocumentChangesFold from './DocumentChangesFold';
import DocumentChangesToolbar from './DocumentChangesToolbar';
import { documentChangesSegments } from './documentChangesSegments';
import { useDocumentChangesNav } from './useDocumentChangesNav';

// A page as it is at `changes.to`, with what changed since `changes.from` marked in it and
// unchanged blocks away from a change folded. Its toolbar sticks to the top of the scrolling
// parent, below a header there when `toolbarClassName` moves it.
export default function DocumentChangesView({
  changes,
  toolbarClassName,
}: {
  changes: DocumentComparison;
  toolbarClassName?: string;
}) {
  const t = useTranslations('documents');
  const root = useRef<HTMLDivElement>(null);
  const nav = useDocumentChangesNav(root);
  const [opened, setOpened] = useState<number[]>([]);
  const { doc, changes: count } = useMemo(
    () => diffDocuments(changes.from.contentJson, changes.to.contentJson),
    [changes],
  );
  const segments = useMemo(() => documentChangesSegments(doc.content ?? []), [doc]);
  const before = changes.from.title.trim() || t('untitled');
  const after = changes.to.title.trim() || t('untitled');

  return (
    <div ref={root}>
      <DocumentChangesToolbar
        changes={changes}
        count={count}
        index={nav.index}
        onNext={nav.next}
        onPrevious={nav.previous}
        className={toolbarClassName}
      />
      <article className="max-w-3xl px-8 pt-4 pb-10">
        {before !== after && (
          <div className="mb-6 text-sm" dir="auto">
            <p className="text-xs text-muted-foreground">{t('pageTitle')}</p>
            <p>
              <del className="doc-del">{before}</del> <ins className="doc-ins">{after}</ins>
            </p>
          </div>
        )}
        {count === 0 && <p className="mb-6 text-sm text-muted-foreground">{t('changes.none')}</p>}
        {segments.map((segment, at) =>
          segment.folded && !opened.includes(at) ? (
            <DocumentChangesFold
              key={at}
              count={segment.blocks.length}
              onOpen={() => setOpened((list) => [...list, at])}
            />
          ) : (
            <DocumentChangesBlocks key={at} blocks={segment.blocks} />
          ),
        )}
      </article>
    </div>
  );
}
