import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import DocumentsRailEmpty from './DocumentsRailEmpty';

export default function DocumentsRailFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('documents');
  return (
    <DocumentsRailEmpty
      title={t('loadFailed')}
      action={
        <Button variant="ghost" size="sm" className="h-7 px-2.5 text-[13px]" onClick={onRetry}>
          <RefreshCw />
          {t('reload')}
        </Button>
      }
    />
  );
}
