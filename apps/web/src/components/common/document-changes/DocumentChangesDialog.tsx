'use client';

import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(88vh,860px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-5 py-4 pe-12 text-start">
          <DialogTitle>{t('changes.title')}</DialogTitle>
          <DialogDescription className="truncate" dir="auto">
            {title.trim() || t('untitled')}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-72 flex-1 overflow-y-auto">
          {open && <DocumentChangesLoader documentId={documentId} from={from} to={to} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
