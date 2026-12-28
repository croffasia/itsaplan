import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';

// The line under a list cut at the widget's row count: how many it leaves out, and a link to
// the page that lists them all.
export default function WidgetMore({ count, href }: { count: number; href: string }) {
  const t = useTranslations('dashboards');
  const format = useFormatter();
  if (count <= 0) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {t('more', { count: format.number(count) })} ·{' '}
      <Link href={href} className="hover:text-foreground hover:underline">
        {t('viewAll')}
      </Link>
    </p>
  );
}
