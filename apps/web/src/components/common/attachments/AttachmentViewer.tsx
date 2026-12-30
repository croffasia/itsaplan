import { PenLine } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Attachment } from '@/lib/api/endpoints/attachments';
import PreviewModal from '@/components/common/overlay/PreviewModal';
import { Button } from '@/components/ui/button';
import AttachmentPreview from './AttachmentPreview';
import { attachmentPreviewKind } from './attachmentPreviewKind';

// Looks at an attachment without inserting it anywhere. With onEdit the header offers
// to edit it, which the caller opens in place of the viewer. With onStep the viewer
// moves to the previous or next file.
export default function AttachmentViewer({
  attachment,
  onEdit,
  editLabel,
  onStep,
  onClose,
}: {
  attachment: Attachment;
  onEdit?: () => void;
  // Screen-reader / tooltip text for the edit control. Defaults to common.edit.
  editLabel?: string;
  onStep?: (direction: 1 | -1) => void;
  onClose: () => void;
}) {
  const t = useTranslations('common');
  const kind = attachmentPreviewKind(attachment);
  if (!kind) return null;
  const label = editLabel ?? t('edit');

  return (
    <PreviewModal
      title={attachment.filename}
      caption={attachment.filename}
      onStep={onStep}
      onClose={onClose}
      controls={
        onEdit && (
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-foreground"
            aria-label={label}
            title={label}
            onClick={onEdit}
          >
            <PenLine />
          </Button>
        )
      }
    >
      <div className="flex h-full items-center justify-center px-5 pb-5">
        {/* A new file starts with a fresh viewer: the document engines read their file once. */}
        <AttachmentPreview key={attachment.id} attachment={attachment} kind={kind} />
      </div>
    </PreviewModal>
  );
}
