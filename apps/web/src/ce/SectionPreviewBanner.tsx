'use client';

import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProFeature } from '@/utils/app';
import UpgradeToProButton from '@/components/common/UpgradeToProButton';
import { cn } from '@/lib/utils';

// Where a section the hosted build and Pro add is available, shown with its preview. A build that
// sells the section on terms of its own replaces it with one that says them. `className` restyles
// the box, as a locked dashboard widget lays it over its drawing.
export default function SectionPreviewBanner({
  feature,
  className,
}: {
  feature: ProFeature;
  className?: string;
}) {
  const t = useTranslations('sections.previews');

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-4 py-2',
        className,
      )}
    >
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Lock className="size-4 shrink-0" />
        {t('available')}
      </p>
      <UpgradeToProButton feature={feature} />
    </div>
  );
}
