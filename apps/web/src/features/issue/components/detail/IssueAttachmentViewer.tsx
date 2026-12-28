import { useState } from 'react';
import type { Attachment } from '@/lib/api/endpoints/attachments';
import AttachmentViewer from '@/components/common/attachments/AttachmentViewer';
import { attachmentPreviewKind } from '@/components/common/attachments/attachmentPreviewKind';
import { isImage } from '@/components/common/editor/attachmentEmbed';
import { useMediaVersions } from '@/context/mediaVersions';
import { useAttachmentsQuery, useReplaceAttachment } from '../../services/attachments.service';
import { baseName } from '../../utils/filename';
import IssueImageAnnotator from '../IssueImageAnnotator';

// A file of the issue, opened from its Attachments list or from a comment. The arrows
// step through the issue's files that have a preview, in the order of the list, and
// wrap around at either end. An image the reader may change switches from the viewer to
// the image editor. The marks become the attachment itself, so wherever it is embedded
// shows them; its id and URL do not change.
export default function IssueAttachmentViewer({
  issueId,
  attachment,
  editable,
  editing: startEditing = false,
  onClose,
}: {
  issueId: number;
  attachment: Attachment;
  editable: boolean;
  // Opens straight in the image editor.
  editing?: boolean;
  onClose: () => void;
}) {
  const { versioned } = useMediaVersions();
  const replace = useReplaceAttachment(issueId);
  const files = useAttachmentsQuery(issueId, false).data ?? [];
  const [shown, setShown] = useState(attachment);
  const [editing, setEditing] = useState(startEditing);
  const current = { ...shown, url: versioned(shown.url) };

  const previewable = files.filter((a) => attachmentPreviewKind(a));
  const index = previewable.findIndex((a) => a.id === shown.id);
  const count = previewable.length;
  const step =
    index >= 0 && count > 1
      ? (direction: 1 | -1) => setShown(previewable[(index + direction + count) % count])
      : undefined;

  if (editing)
    return (
      <IssueImageAnnotator
        src={current.url}
        savedName={baseName(shown.filename)}
        onSave={(file) => {
          replace.mutate({ publicId: shown.id, file });
          onClose();
        }}
        onClose={onClose}
      />
    );

  return (
    <AttachmentViewer
      attachment={current}
      onEdit={editable && isImage(shown) ? () => setEditing(true) : undefined}
      onStep={step}
      onClose={onClose}
    />
  );
}
