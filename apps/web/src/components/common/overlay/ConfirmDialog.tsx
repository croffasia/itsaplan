import { type ReactNode, useState } from 'react';
import Modal from './Modal';
import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';

// A modal whose confirm button owns the busy state and the try/catch around the action.
export default function ConfirmDialog({
  title,
  scope,
  children,
  confirmLabel,
  confirmDisabled = false,
  destructive = true,
  wide = false,
  onConfirm,
  onClose,
}: {
  title: string;
  // See Modal.
  scope?: ReactNode;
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
    <Modal
      title={title}
      scope={scope}
      onClose={onClose}
      wide={wide}
      className={wide ? undefined : 'sm:max-w-[480px]'}
      hideClose
    >
      <div className="flex flex-col gap-6">
        {children && <div className="flex flex-col gap-4 wrap-anywhere">{children}</div>}
        <div className="flex justify-end gap-2">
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
