import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';

const code = (chunks: ReactNode) => (
  <span dir="ltr" className="font-mono font-medium text-foreground">
    {chunks}
  </span>
);

// Asks before the URL of a team or a workspace changes. Paths with the old slug lead to the new
// one, and only the last old slug does: one kept from an earlier change stops working.
export default function TeamSlugChangeDialog({
  prefix,
  from,
  to,
  previous,
  onConfirm,
  onClose,
}: {
  // What comes before the slug in a path: '' for a workspace, '/acme' for a team of acme.
  prefix: string;
  from: string;
  to: string;
  previous: string | null;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('teams.slugChange');
  const url = (slug: string) => `${prefix}/${slug}`;

  return (
    <ConfirmDialog
      title={t('title')}
      confirmLabel={t('confirm')}
      destructive={false}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>{t.rich('redirect', { from: url(from), to: url(to), code })}</p>
        {previous && previous !== to && <p>{t.rich('lost', { previous: url(previous), code })}</p>}
        <p>{t.rich('once', { from: url(from), code })}</p>
      </div>
    </ConfirmDialog>
  );
}
