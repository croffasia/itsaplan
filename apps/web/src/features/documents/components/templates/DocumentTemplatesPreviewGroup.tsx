'use client';

import type { LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SECTION_PREVIEW_CONTENT_CLASS } from '@/components/common/page/SectionPreview';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const ROW_GRID = 'grid min-w-[640px] grid-cols-[44%_24%_18%_14%] items-center border-b';

const COLUMNS = ['name', 'offeredIn', 'updatedBy', 'updated'] as const;

// One kind of template: what it is and the plans that include it, over its list laid out as the
// library shows it, with skeletons where the library shows where each one is offered, who changed
// it and when.
export default function DocumentTemplatesPreviewGroup({
  title,
  text,
  plans,
  icon: Icon,
  samples,
}: {
  title: string;
  text: string;
  plans: string;
  icon: LucideIcon;
  samples: string[];
}) {
  const t = useTranslations('sections.previews.documentTemplates');

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{plans}</p>
      </div>
      <div className={cn(SECTION_PREVIEW_CONTENT_CLASS, 'overflow-hidden')} aria-hidden>
        <div className={cn(ROW_GRID, 'py-2 text-xs font-medium text-muted-foreground')}>
          {COLUMNS.map((column) => (
            <span key={column} className="px-3">
              {t(`columns.${column}`)}
            </span>
          ))}
        </div>
        {samples.map((sample) => (
          <div key={sample} className={cn(ROW_GRID, 'py-3')}>
            <span className="flex min-w-0 items-center gap-2.5 px-3 text-sm font-medium">
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{sample}</span>
            </span>
            <div className="px-3">
              <Skeleton className="h-3.5 w-3/5" />
            </div>
            <div className="px-3">
              <Skeleton className="h-3.5 w-2/3" />
            </div>
            <div className="px-3">
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
