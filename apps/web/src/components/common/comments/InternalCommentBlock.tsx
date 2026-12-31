import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

// The panel that holds internal comments. A list that draws its comments one by one gives each
// its own part, and the parts between the one that `starts` the panel and the one that `ends` it
// join into one.
export default function InternalCommentBlock({
  starts = true,
  ends = true,
  children,
}: {
  starts?: boolean;
  ends?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('issue.comments');
  return (
    <div
      role="group"
      aria-label={t('internalDiscussion')}
      className={cn(
        'relative bg-group-row px-4',
        starts && 'rounded-t-xl pt-3.5',
        ends && 'rounded-b-xl pb-1',
      )}
    >
      {starts && (
        <p
          className="flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground"
          title={t('visibility.internalHint')}
        >
          <Lock className="size-3 text-warning" />
          {t('internalDiscussion')}
        </p>
      )}
      {children}
    </div>
  );
}
