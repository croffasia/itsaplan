import { useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';

export default function ReleaseModal({
  title,
  submitLabel,
  version,
  pending,
  disabled,
  destructive,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  submitLabel?: string;
  version?: number;
  pending: boolean;
  disabled?: boolean;
  destructive?: boolean;
  onSubmit?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('releases');
  const id = useId();
  // A live refresh must never rebase an open form onto someone else's edit.
  const [opened] = useState(version);
  const stale = opened !== version;
  const blocked = pending || disabled || stale;

  return (
    <Modal
      title={title}
      onClose={() => {
        if (!pending) onClose();
      }}
      footer={
        onSubmit && (
          <Button
            type="submit"
            form={id}
            variant={destructive ? 'destructive' : 'default'}
            disabled={blocked}
          >
            {submitLabel ?? title}
          </Button>
        )
      }
    >
      <form
        id={id}
        onSubmit={(event) => {
          event.preventDefault();
          if (!blocked) onSubmit?.();
        }}
      >
        <fieldset className="min-w-0" disabled={pending || stale}>
          {children}
        </fieldset>
        {stale && !pending && (
          <p role="alert" className="mt-3 text-sm text-warning">
            {t('stale')}
          </p>
        )}
      </form>
    </Modal>
  );
}
