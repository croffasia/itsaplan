import { ArrowUpRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { docsUrl } from '@/utils/app';

// The documentation of a section with nothing in it yet, beside its main action. While it shows,
// the DocsLink of the page around it is hidden.
export default function DocsButton({ page }: { page: string }) {
  const t = useTranslations('common');
  const locale = useLocale();
  return (
    <Button variant="ghost" size="sm" asChild data-docs-button>
      <a href={docsUrl(locale, page)} target="_blank" rel="noreferrer">
        {t('documentation')}
        <ArrowUpRight className="size-3.5 opacity-70" />
      </a>
    </Button>
  );
}
