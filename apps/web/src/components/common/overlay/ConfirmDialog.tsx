import { type ReactNode, useState } from 'react';
import Modal from './Modal';
import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

// A modal whose confirm button owns the busy state and the try/catch around the action.
export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  confirmDisabled = false,
  destructive = true,
  wide = false,
  onConfirm,
  onClose,
}: {
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  confirmDisabled?: boolean;
  destructive?: boolean;
  wide?: boolean | 'xl';
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('common');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } catch {
      // The failed action is toasted by the global mutation handler; keep the
      // dialog open so the user can retry or cancel.
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose} wide={wide} hideClose className="gap-2">
      <div className="flex flex-col">
        {children}
        <div className={cn('flex justify-end gap-2', children ? 'mt-6' : 'mt-4')}>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            onClick={confirm}
            disabled={busy || confirmDisabled}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
