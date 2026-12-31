import { useTranslations } from 'next-intl';
import { Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Stands in for the issue form: why it cannot open, or that it is still loading.
export default function ShareTargetCard({
  failure,
  onClose,
}: {
  failure: string | null;
  onClose: () => void;
}) {
  const t = useTranslations('issue.create');
  const tCommon = useTranslations('common');
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-md space-y-5 rounded-xl border bg-background p-5 shadow-sm">
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <Share2 className="size-5 text-muted-foreground" />
          {t('title')}
        </h1>
        {failure ? (
          <>
            <p role="alert" className="text-sm text-muted-foreground">
              {failure}
            </p>
            <Button onClick={onClose}>{tCommon('close')}</Button>
          </>
        ) : (
          <p role="status">{tCommon('loading')}</p>
        )}
      </div>
    </main>
  );
}
