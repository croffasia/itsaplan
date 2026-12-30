import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

export default function InternalCommentMark({ className }: { className?: string }) {
  const t = useTranslations('issue.comments.visibility');
  return (
    <span
      className={cn('flex shrink-0 items-center gap-1 text-xs text-muted-foreground', className)}
      title={t('internalHint')}
    >
      <Lock className="size-3 text-warning" />
      {t('internal')}
    </span>
  );
}
