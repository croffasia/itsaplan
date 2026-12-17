import { useState } from 'react';
import { PenLine } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Attachment } from '@/lib/api/endpoints/attachments';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import AttachmentPreview from './AttachmentPreview';
import { attachmentPreviewKind } from './attachmentPreviewKind';

// Looks at an attachment without inserting it anywhere. With onEdit the header offers
// to edit it, which the caller opens in place of the viewer.
export default function AttachmentViewer({
  attachment,
  onEdit,
  onClose,
}: {
  attachment: Attachment;
  onEdit?: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('common');
  const [fullscreen, setFullscreen] = useState(false);
  const kind = attachmentPreviewKind(attachment);
  if (!kind) return null;

  return (
    <Modal
      title={attachment.filename}
      onClose={onClose}
      wide="xl"
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      controls={
        onEdit && (
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-foreground"
            aria-label={t('edit')}
            title={t('edit')}
            onClick={onEdit}
          >
            <PenLine />
          </Button>
        )
      }
    >
      <div className={cn('flex min-h-0 items-center justify-center', fullscreen && 'flex-1 pb-4')}>
        <AttachmentPreview attachment={attachment} kind={kind} fullscreen={fullscreen} />
      </div>
    </Modal>
  );
}
