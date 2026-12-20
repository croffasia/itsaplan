import { TextQuote } from 'lucide-react';
import { useTranslations } from 'next-intl';

// The text of the page a thread of comments is about, marked as the page marks it.
export default function DiscussionCommentQuote({ quote }: { quote: string }) {
  const t = useTranslations('discussions');
  return (
    <figure className="min-w-0 space-y-1">
      <figcaption className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <TextQuote className="size-3.5 shrink-0" aria-hidden />
        {t('quote')}
      </figcaption>
      <blockquote className="line-clamp-3 text-[13px] leading-5 text-foreground/80" dir="auto">
        <mark className="rounded-[2px] border-b-2 border-[color-mix(in_oklab,var(--warning)_55%,transparent)] bg-[color-mix(in_oklab,var(--warning)_15%,transparent)] box-decoration-clone px-0.5 text-inherit">
          {quote}
        </mark>
      </blockquote>
    </figure>
  );
}
