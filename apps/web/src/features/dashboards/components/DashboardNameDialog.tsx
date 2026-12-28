import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import Modal from '@/components/common/overlay/Modal';
import { Input } from '@/components/ui/input';

// A small name prompt used for both create and rename.
export default function DashboardNameDialog({
  open,
  title,
  initial,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  initial: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const t = useTranslations('dashboards');
  const tCommon = useTranslations('common');
  const [name, setName] = useState(initial);
  if (!open) return null;

  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim();
          if (trimmed) onSubmit(trimmed);
        }}
      >
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('namePlaceholder')}
        />
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={!name.trim()}>
            {tCommon('save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
