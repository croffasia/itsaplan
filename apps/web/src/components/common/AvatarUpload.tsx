'use client';

import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Trash2, Upload } from 'lucide-react';
import { useStorageSettingsQuery } from '@/services/storage.service';
import { Button } from '@/components/ui/button';

// The raster image types the API accepts. The API enforces the real limits; this only narrows
// the file picker.
const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/avif';

// Uploads or removes an avatar at once, apart from any form around it. `onUpload` and
// `onRemove` call the API and refresh what shows the avatar.
export default function AvatarUpload({
  preview,
  hasImage,
  onUpload,
  onRemove,
}: {
  preview: ReactNode;
  hasImage: boolean;
  onUpload: (file: File) => Promise<unknown>;
  onRemove: () => Promise<unknown>;
}) {
  const t = useTranslations('common.avatar');
  const tCommon = useTranslations('common');
  const inputRef = useRef<HTMLInputElement>(null);
  const [tooLarge, setTooLarge] = useState(false);
  const maxAvatarMb = useStorageSettingsQuery().data?.maxAvatarMb;
  const upload = useMutation({
    mutationFn: onUpload,
    onSuccess: () => toast.success(t('updated')),
  });
  const remove = useMutation({
    mutationFn: onRemove,
    onSuccess: () => toast.success(t('removed')),
  });
  const busy = upload.isPending || remove.isPending;

  let uploadLabel = hasImage ? t('change') : t('upload');
  if (upload.isPending) uploadLabel = t('uploading');

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // So the same file can be picked again.
    e.target.value = '';
    if (!file) return;
    const over = !!maxAvatarMb && file.size > maxAvatarMb * 1024 * 1024;
    setTooLarge(over);
    if (!over) upload.mutate(file);
  }

  return (
    <div className="flex items-center gap-4">
      {preview}
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={onPick} />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5"
            disabled={busy}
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
              disabled={busy}
              onClick={() => {
                setTooLarge(false);
                remove.mutate();
              }}
            >
              <Trash2 className="size-3.5" />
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
