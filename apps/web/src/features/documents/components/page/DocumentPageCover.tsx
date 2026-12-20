'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useCoverReposition } from '../../hooks/useCoverReposition';
import { coverGradient, type DocumentCoverPatch } from '../../utils/documentCover';
import DocumentCover from '../DocumentCover';
import type { UploadDocumentImage } from '../DocumentMarkdownEditor';
import DocumentCoverPicker from './DocumentCoverPicker';
import type { DocumentImagePage } from './DocumentImageMenu';

// The controls sit on the cover itself, so they get a surface of their own.
const CONTROL = 'h-7 bg-background/85 px-2.5 text-[13px] backdrop-blur hover:bg-background';

// The cover of a page open for editing: it is changed and repositioned in place.
export default function DocumentPageCover({
  page,
  cover,
  position,
  className,
  onChange,
  onUploadImage,
}: {
  page: DocumentImagePage;
  cover: string;
  position: number;
  className: string;
  onChange: (cover: DocumentCoverPatch) => Promise<unknown>;
  onUploadImage?: UploadDocumentImage;
}) {
  const t = useTranslations('documents');
  const reposition = useCoverReposition(position);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const saved = await onChange({ coverPosition: Math.round(reposition.position) });
    setSaving(false);
    if (saved) reposition.stop();
  };

  return (
    <DocumentCover
      cover={cover}
      position={reposition.position}
      imageRef={reposition.imageRef}
      className={cn('group/cover', className)}
    >
      {reposition.repositioning ? (
        <>
          <div
            className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
            {...reposition.handlers}
          />
          <span className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md bg-background/85 px-3 py-1.5 text-[13px] backdrop-blur">
            {t('coverDragHint')}
          </span>
          <div className="absolute end-4 bottom-3 flex gap-1">
            <Button type="button" size="sm" className="h-7" disabled={saving} onClick={save}>
              {t('savePosition')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={CONTROL}
              disabled={saving}
              onClick={reposition.stop}
            >
              {t('cancel')}
            </Button>
          </div>
        </>
      ) : (
        <div className="absolute end-4 bottom-3 flex gap-1 opacity-0 transition-opacity group-hover/cover:opacity-100 focus-within:opacity-100 has-aria-expanded:opacity-100 [@media(hover:none)]:opacity-100">
          <DocumentCoverPicker
            page={page}
            cover={cover}
            onChange={(next) => void onChange(next)}
            onUploadImage={onUploadImage}
          >
            <Button type="button" variant="ghost" size="sm" className={CONTROL}>
              {t('changeCover')}
            </Button>
          </DocumentCoverPicker>
          {!coverGradient(cover) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={CONTROL}
              onClick={reposition.start}
            >
              {t('repositionCover')}
            </Button>
          )}
        </div>
      )}
    </DocumentCover>
  );
}
