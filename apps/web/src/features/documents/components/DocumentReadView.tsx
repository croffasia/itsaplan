import type { ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import { useTranslations } from 'next-intl';
import type { ProjectDocument } from '@/lib/api/endpoints/documents';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { cn } from '@/lib/utils';
import DocumentCover from './DocumentCover';
import DocumentMarkdownEditor from './DocumentMarkdownEditor';

const noop = () => {};

// A page read only, as its Docs show it. The text keeps to a 720px column, 880px with
// `wideColumn` for a dialog with room to spare, unless the page is set to full width;
// `children` follow it in the same column.
export default function DocumentReadView({
  spaceKey,
  document,
  onReady = noop,
  wideColumn = false,
  children,
}: {
  spaceKey?: string;
  document: Pick<
    ProjectDocument,
    | 'id'
    | 'title'
    | 'icon'
    | 'cover'
    | 'coverPosition'
    | 'content'
    | 'contentJson'
    | 'fullWidth'
    | 'updatedAt'
  >;
  onReady?: (editor: Editor | null) => void;
  wideColumn?: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations('documents');
  const relativeTime = useRelativeTime();

  return (
    <>
      {document.cover && (
        <DocumentCover
          cover={document.cover}
          position={document.coverPosition}
          className="h-[clamp(120px,30vh,280px)]"
        />
      )}
      <div
        className={cn(
          'mx-auto box-content px-[clamp(1rem,4vw,3.5rem)] pt-12',
          !document.fullWidth && (wideColumn ? 'max-w-220' : 'max-w-180'),
        )}
      >
        <h1
          className="flex items-center gap-3 text-[clamp(1.875rem,4vw,2.5rem)] leading-[1.12] font-semibold tracking-[-0.035em] text-balance"
          dir="auto"
        >
          {document.icon && (
            <span className="shrink-0" aria-hidden>
              {document.icon}
            </span>
          )}
          <span className="min-w-0 break-words">{document.title || t('untitled')}</span>
        </h1>
        <p className="mt-2.5 mb-8 text-[13px] text-muted-foreground">
          {t('updated', { time: relativeTime(document.updatedAt) })}
        </p>
        {!document.content.trim() && (
          <p className="text-base text-subtle-foreground">{t('sharedPageEmpty')}</p>
        )}
        <DocumentMarkdownEditor
          key={document.id}
          spaceKey={spaceKey}
          documentId={document.id}
          defaultValue={document.content}
          defaultJson={document.contentJson}
          editable={false}
          placeholder=""
          onReady={onReady}
          onChange={noop}
          onBlur={noop}
        />
        {children}
      </div>
    </>
  );
}
