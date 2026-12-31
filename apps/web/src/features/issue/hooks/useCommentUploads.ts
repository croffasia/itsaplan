import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Attachment } from '@/lib/api/endpoints/attachments';
import { isImage } from '@/components/common/editor/attachmentEmbed';
import { useStorageSettingsQuery } from '@/services/storage.service';
import { attachmentError } from '@/utils/uploadLimits';
import { useAttachmentsQuery, useUploadAttachment } from '../services/attachments.service';

// The files a comment embeds. Each one is uploaded as an attachment of the issue, so
// it is listed with the issue's files. Only the readers of internal comments see an
// `internal` one until a comment for everyone holds it. `uploading` holds while any upload
// is running.
export function useCommentUploads(issueId: number, internal: boolean) {
  const upload = useUploadAttachment();
  const limits = useStorageSettingsQuery().data;
  const tUpload = useTranslations('common.uploadLimits');
  const images = (useAttachmentsQuery(issueId).data ?? []).filter(isImage);
  const [running, setRunning] = useState(0);

  async function uploadFile(file: File): Promise<Attachment> {
    // The api enforces the same limits; checking here avoids sending a file that is
    // going to be refused.
    const reason = attachmentError(file, limits, tUpload);
    if (reason) {
      toast.error(reason);
      throw new Error(reason);
    }
    setRunning((n) => n + 1);
    try {
      return await upload.mutateAsync({ issueId, file, internal });
    } finally {
      setRunning((n) => n - 1);
    }
  }

  return { uploadFile, uploading: running > 0, images };
}
