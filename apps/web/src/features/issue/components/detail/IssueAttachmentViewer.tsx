import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Attachment } from '@/lib/api/endpoints/attachments';
import AttachmentViewer from '@/components/common/attachments/AttachmentViewer';
import { attachmentPreviewKind } from '@/components/common/attachments/attachmentPreviewKind';
import { isImage } from '@/components/common/editor/attachmentEmbed';
import { useMediaVersions } from '@/context/mediaVersions';
import {
  useAttachmentsQuery,
  useOnlyOfficeAvailableQuery,
  useReplaceAttachment,
} from '../../services/attachments.service';
import { isOnlyOfficeEditable } from '../../utils/onlyOfficeEditable';
import { baseName } from '../../utils/filename';
import IssueImageAnnotator from '../IssueImageAnnotator';
import IssueOnlyOfficeEditor from './IssueOnlyOfficeEditor';

// A file of the issue, opened from its Attachments list or from a comment. The arrows
// step through the issue's files that have a preview, in the order of the list, and
// wrap around at either end. An image the reader may change switches from the viewer to
// the image editor. An Office file opens in OnlyOffice when the instance has it on.
// The marks become the attachment itself, so wherever it is embedded shows them; its
// id and URL do not change.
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
  // Opens straight in the image or OnlyOffice editor when the file supports it.
  editing?: boolean;
  onClose: () => void;
}) {
  const tOnlyOffice = useTranslations('common.onlyOffice');
  const { versioned } = useMediaVersions();
  const replace = useReplaceAttachment(issueId);
  const files = useAttachmentsQuery(issueId, false).data ?? [];
  const onlyOfficeOn = useOnlyOfficeAvailableQuery().data === true;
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

  const canEditImage = editable && isImage(shown);
  const canEditOffice = editable && onlyOfficeOn && isOnlyOfficeEditable(shown);

  if (editing && canEditOffice) {
    return (
      <IssueOnlyOfficeEditor
        issueId={issueId}
        publicId={shown.id}
        filename={shown.filename}
        attachmentUrl={shown.url}
        onClose={onClose}
      />
    );
  }

  if (editing && canEditImage) {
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
  }

  return (
    <AttachmentViewer
      attachment={current}
      onEdit={canEditImage || canEditOffice ? () => setEditing(true) : undefined}
      editLabel={canEditOffice ? tOnlyOffice('edit') : undefined}
      onStep={step}
      onClose={onClose}
    />
  );
}
