import { useState } from 'react';
import type { Attachment } from '@/lib/api/endpoints/attachments';
import AttachmentViewer from '@/components/common/attachments/AttachmentViewer';
import { isImage } from '@/components/common/editor/attachmentEmbed';
import { useMediaVersions } from '@/context/mediaVersions';
import { useReplaceAttachment } from '../../services/attachments.service';
import { baseName } from '../../utils/filename';
import IssueImageAnnotator from '../IssueImageAnnotator';

// A file of the issue, opened from its Attachments list or from a comment. An image the
// reader may change switches from the viewer to the image editor. The marks become the
// attachment itself, so wherever it is embedded shows them; its id and URL do not change.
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
  const [editing, setEditing] = useState(startEditing);
  const current = { ...attachment, url: versioned(attachment.url) };

  if (editing)
    return (
      <IssueImageAnnotator
        src={current.url}
        savedName={baseName(attachment.filename)}
        onSave={(file) => {
          replace.mutate({ publicId: attachment.id, file });
          onClose();
        }}
        onClose={onClose}
      />
    );

  return (
    <AttachmentViewer
      attachment={current}
      onEdit={editable && isImage(attachment) ? () => setEditing(true) : undefined}
      onClose={onClose}
    />
  );
}
