import { useState } from 'react';
import type { Attachment } from '@/lib/api/endpoints/attachments';
import { isImage } from '@/components/common/editor/attachmentEmbed';
import type { ImageActions } from '@/components/common/editor/imageActionsContext';
import { useAttachmentsQuery } from '../services/attachments.service';

// The issue's files its description and comments show, opened in the viewer or straight
// in the image editor. The list is the one the issue detail loads: a page without it,
// such as a public share, opens nothing.
export function useIssueImages(issueId: number, canEdit: boolean) {
  const files = useAttachmentsQuery(issueId, false).data;
  const [opened, setOpened] = useState<{ attachment: Attachment; editing: boolean } | null>(null);

  const actions: ImageActions = (src) => {
    // A shown image carries a version in its query once it is replaced.
    const attachment = files?.find((a) => a.url === src.split('?')[0]);
    if (!attachment) return null;
    return {
      view: () => setOpened({ attachment, editing: false }),
      edit:
        canEdit && isImage(attachment) ? () => setOpened({ attachment, editing: true }) : undefined,
    };
  };

  return { opened, close: () => setOpened(null), actions };
}
