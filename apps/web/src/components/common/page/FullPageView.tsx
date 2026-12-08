import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import AccountSectionNav from '@/components/layout/AccountSectionNav';
import PageHeader from './PageHeader';

// The chrome of an account page, rendered outside the app shell: its own top bar with a
// back link and a label, the account sections on the left, and a centered column with a
// header (title and description).
export default function FullPageView({
  label,
  title,
  description,
  actions,
  nav,
  children,
}: {
  label: string;
  title: string;
  description: ReactNode;
  // Rendered on the right of the header row.
  actions?: ReactNode;
  // A rail of the page's own sections, placed right of the content column; the column
  // widens to make room for it.
  nav?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('common');
  return (
    <div className="min-h-svh bg-background">
      <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b bg-background px-4">
        <Button asChild variant="ghost" size="icon" className="size-8" title={t('back')}>
          <Link href="/">
            <ArrowLeft />
          </Link>
        </Button>
        <span className="text-sm font-medium">{label}</span>
      </header>
      <div className="flex flex-col lg:flex-row">
        <aside className="shrink-0 border-b p-3 lg:sticky lg:top-12 lg:h-[calc(100svh-3rem)] lg:w-56 lg:overflow-y-auto lg:border-e lg:border-b-0">
          <AccountSectionNav />
        </aside>
        <div
          className={cn(
            'mx-auto flex w-full min-w-0 gap-10 px-8 py-10',
            nav ? 'max-w-[1000px]' : 'max-w-3xl',
          )}
        >
          <div className="w-full max-w-3xl min-w-0">
            <PageHeader title={title} description={description} actions={actions} />
            {children}
          </div>
          {nav}
        </div>
      </div>
    </div>
  );
}
