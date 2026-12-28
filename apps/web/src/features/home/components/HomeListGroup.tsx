import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

const SHOWN = 10;

// A titled block of rows in a home list. A long one shows its first rows and opens the
// rest on demand, so every group stays in view.
export default function HomeListGroup({
  title,
  rows,
}: {
  title: string;
  rows: readonly ReactNode[];
}) {
  const t = useTranslations('home');
  const [open, setOpen] = useState(false);
  const hidden = open ? 0 : rows.length - SHOWN;

  return (
    <section className="flex flex-col">
      <h3 className="flex h-8 items-end px-3 pb-1 text-xs font-medium text-muted-foreground">
        {title}
      </h3>
      {hidden > 0 ? rows.slice(0, SHOWN) : rows}
      {hidden > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start px-3 text-muted-foreground"
          onClick={() => setOpen(true)}
        >
          {t('showMore', { count: hidden })}
        </Button>
      )}
    </section>
  );
}
