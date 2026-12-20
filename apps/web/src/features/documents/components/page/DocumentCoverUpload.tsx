'use client';

import { useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useDocumentAssetsQuery } from '../../services/documents.service';
import { firstImageFile, type UploadDocumentImage } from '../DocumentMarkdownEditor';
import DocumentImageLibrary from './DocumentImageLibrary';
import type { DocumentImagePage } from './DocumentImageMenu';

// A new image from the computer, or one already uploaded to the page.
export default function DocumentCoverUpload({
  page,
  onUploadImage,
  onPick,
}: {
  page: DocumentImagePage;
  onUploadImage?: UploadDocumentImage;
  onPick: (cover: string) => void;
}) {
  const t = useTranslations('documents');
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const assets = useDocumentAssetsQuery(page.spaceKey, page.documentId);
  const images = assets.data?.filter((asset) => asset.contentType.startsWith('image/')) ?? [];

  const upload = (file: File | null) => {
    if (!file || !onUploadImage) return;
    setUploading(true);
    onUploadImage(file)
      .then((asset) => onPick(asset.url))
      // The shared mutation handler reports a failed upload.
      .catch(() => undefined)
      .finally(() => setUploading(false));
  };

  return (
    <>
      {onUploadImage && (
        <>
          <input
            ref={fileInput}
            className="sr-only"
            type="file"
            accept="image/*"
            tabIndex={-1}
            aria-label={t('toolbar.uploadImage')}
            onChange={(event) => {
              upload(firstImageFile(event.target.files));
              event.currentTarget.value = '';
            }}
          />
          <button
            type="button"
            className="flex w-full items-center gap-2.5 rounded-md bg-muted/60 p-2 text-start transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            disabled={uploading}
            onClick={() => fileInput.current?.click()}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">
              {uploading ? (
                <Loader2 className="size-4 animate-spin text-muted-foreground" />
              ) : (
                <Upload className="size-4 text-muted-foreground" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{t('toolbar.uploadImage')}</span>
              <span className="block text-xs text-muted-foreground">{t('coverUploadHint')}</span>
            </span>
          </button>
        </>
      )}
      <p className="px-1 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
        {t('coverPageImages')}
      </p>
      <DocumentImageLibrary
        loading={assets.isLoading}
        images={images}
        label={(name) => t('useAsCover', { name })}
        onInsert={(asset) => onPick(asset.url)}
      />
    </>
  );
}
