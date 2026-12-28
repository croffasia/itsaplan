'use client';

import { useTranslations } from 'next-intl';
import Modal from '@/components/common/overlay/Modal';
import DocumentChangesLoader from './DocumentChangesLoader';

// What changed on a page from version `from` to version `to`, the current one without it.
export default function DocumentChangesDialog({
  documentId,
  title,
  from,
  to,
  open,
  onOpenChange,
}: {
  documentId: number;
  title: string;
  from: number;
  to?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('documents');

  if (!open) return null;

  return (
    <Modal
      title={t('changes.title')}
      description={
        <span dir="auto" className="block truncate">
          {title.trim() || t('untitled')}
        </span>
      }
      onClose={() => onOpenChange(false)}
      wide="xl"
      flush
    >
      <div className="min-h-72 border-t">
        <DocumentChangesLoader documentId={documentId} from={from} to={to} />
      </div>
    </Modal>
  );
}
