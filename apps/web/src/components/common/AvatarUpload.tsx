'use client';

import type { ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import AvatarPicker from './AvatarPicker';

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
  const upload = useMutation({
    mutationFn: onUpload,
    onSuccess: () => toast.success(t('updated')),
  });
  const remove = useMutation({
    mutationFn: onRemove,
    onSuccess: () => toast.success(t('removed')),
  });

  return (
    <AvatarPicker
      preview={preview}
      hasImage={hasImage}
      uploading={upload.isPending}
      disabled={upload.isPending || remove.isPending}
      onPick={(file) => upload.mutate(file)}
      onRemove={() => remove.mutate()}
    />
  );
}
