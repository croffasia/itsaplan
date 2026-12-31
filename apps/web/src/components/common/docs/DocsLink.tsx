import { ArrowUpRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { docsUrl } from '@/utils/app';

// The documentation of a page or a block, at the end of its description.
export default function DocsLink({ page }: { page: string }) {
  const t = useTranslations('common');
  const locale = useLocale();
  return (
    <a
      href={docsUrl(locale, page)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 whitespace-nowrap text-foreground group-has-[[data-docs-button]]/page:hidden hover:underline"
    >
      {t('learnMore')}
      <ArrowUpRight className="size-[1em] opacity-70" />
    </a>
  );
}
