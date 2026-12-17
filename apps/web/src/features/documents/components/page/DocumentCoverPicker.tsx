'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { DocumentCoverPatch } from '../../utils/documentCover';
import type { UploadDocumentImage } from '../DocumentMarkdownEditor';
import DocumentCoverGallery from './DocumentCoverGallery';
import DocumentCoverLink from './DocumentCoverLink';
import DocumentCoverUpload from './DocumentCoverUpload';
import type { DocumentImagePage } from './DocumentImageMenu';

// `children` is the trigger. A new cover starts centred.
export default function DocumentCoverPicker({
  page,
  cover,
  onChange,
  onUploadImage,
  children,
}: {
  page: DocumentImagePage;
  cover: string | null;
  onChange: (cover: DocumentCoverPatch) => void;
  onUploadImage?: UploadDocumentImage;
  children: ReactNode;
}) {
  const t = useTranslations('documents');
  const [open, setOpen] = useState(false);

  const pick = (next: string | null) => {
    onChange({ cover: next, coverPosition: 50 });
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-2" aria-label={t('pageCover')}>
        <Tabs defaultValue="gallery" className="gap-1.5">
          <div className="flex items-center gap-2 px-1">
            <TabsList variant="line" className="h-8 flex-1 gap-3 border-b-0">
              <TabsTrigger value="gallery">{t('coverGallery')}</TabsTrigger>
              <TabsTrigger value="upload">{t('coverUpload')}</TabsTrigger>
              <TabsTrigger value="link">{t('coverLink')}</TabsTrigger>
            </TabsList>
            {cover && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[13px] text-muted-foreground"
                onClick={() => pick(null)}
              >
                {t('removeCover')}
              </Button>
            )}
          </div>
          <TabsContent value="gallery">
            <DocumentCoverGallery cover={cover} onPick={pick} />
          </TabsContent>
          <TabsContent value="upload">
            <DocumentCoverUpload page={page} onUploadImage={onUploadImage} onPick={pick} />
          </TabsContent>
          <TabsContent value="link">
            <DocumentCoverLink onPick={pick} />
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
