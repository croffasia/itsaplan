'use client';

import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Trash, Upload } from 'lucide-react';
import { useStorageSettingsQuery } from '@/services/storage.service';
import { Button } from '@/components/ui/button';

// The raster image types the API accepts. The API enforces the real limits; this only narrows
// the file picker.
const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/avif';

// An avatar with the buttons that pick an image for it and take the image off. The caller keeps
// the picked file or uploads it.
export default function AvatarPicker({
  preview,
  hasImage,
  uploading = false,
  disabled,
  onPick,
  onRemove,
}: {
  preview: ReactNode;
  hasImage: boolean;
  uploading?: boolean;
  disabled: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('common.avatar');
  const tCommon = useTranslations('common');
  const inputRef = useRef<HTMLInputElement>(null);
  const [tooLarge, setTooLarge] = useState(false);
  const maxAvatarMb = useStorageSettingsQuery().data?.maxAvatarMb;

  let uploadLabel = hasImage ? t('change') : t('upload');
  if (uploading) uploadLabel = t('uploading');

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // So the same file can be picked again.
    e.target.value = '';
    if (!file) return;
    const over = !!maxAvatarMb && file.size > maxAvatarMb * 1024 * 1024;
    setTooLarge(over);
    if (!over) onPick(file);
  }

  return (
    <div className="flex items-center gap-4">
      {preview}
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={pick} />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="size-3.5" />
            {uploadLabel}
          </Button>
          {hasImage && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground hover:text-destructive"
              disabled={disabled}
              onClick={() => {
                setTooLarge(false);
                onRemove();
              }}
            >
              <Trash className="size-3.5" />
              {tCommon('delete')}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {t('formats')}
          {maxAvatarMb ? ` ${t('maxSize', { mb: maxAvatarMb })}` : ''}
        </p>
        {tooLarge && maxAvatarMb && (
          <p className="text-sm text-destructive">{t('tooLarge', { mb: maxAvatarMb })}</p>
        )}
      </div>
    </div>
  );
}
