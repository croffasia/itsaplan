import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { formatShortDate } from '@/utils/dates';
import DocumentDetailsValue from './DocumentDetailsValue';

// Whether the page has a live public link, and until when.
export default function DocumentDetailsPublicLink({
  shared,
  expiresAt,
  onOpenAccess,
}: {
  shared: boolean;
  expiresAt: string | null;
  onOpenAccess?: () => void;
}) {
  const t = useTranslations('documents');
  if (!shared) {
    return (
      <DocumentDetailsValue interactive={false}>
        <span className="truncate text-muted-foreground">{t('inspector.off')}</span>
      </DocumentDetailsValue>
    );
  }
  return (
    <DocumentDetailsValue interactive={Boolean(onOpenAccess)} onClick={onOpenAccess}>
      <Globe />
      {t('publicLink.on')}
      <span className="truncate text-muted-foreground">
        {expiresAt
          ? t('inspector.until', { date: formatShortDate(expiresAt) })
          : t('inspector.noExpiry')}
      </span>
    </DocumentDetailsValue>
  );
}
