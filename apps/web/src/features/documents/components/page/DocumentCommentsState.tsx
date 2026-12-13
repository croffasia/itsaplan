import { MessageSquare } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

// What the comments panel shows in place of threads: the list loading, a failed load
// with a retry, or `title` and `hint` when the tab has none.
export default function DocumentCommentsState({
  kind,
  title,
  hint,
  onRetry,
}: {
  kind: 'loading' | 'failed' | 'empty';
  title?: string;
  hint?: string;
  onRetry?: () => void;
}) {
  const t = useTranslations('documents.comments');

  if (kind === 'loading') {
    return (
      <p className="m-auto px-6 py-12 text-center text-[13px] text-muted-foreground">
        {t('loading')}
      </p>
    );
  }
  if (kind === 'failed') {
    return (
      <div className="m-auto px-6 py-12 text-center text-[13px] text-muted-foreground">
        <p>{t('loadFailed')}</p>
        <Button variant="ghost" size="sm" className="mt-2" onClick={onRetry}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  return (
    <div className="m-auto flex max-w-[32ch] flex-col items-center px-6 py-12 text-center">
      <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <MessageSquare className="size-5" />
      </span>
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{hint}</p>}
    </div>
  );
}
