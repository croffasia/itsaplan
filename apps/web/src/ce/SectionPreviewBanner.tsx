'use client';

import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PRO_FEATURE_PLAN, type ProFeature, type ProPlan } from '@/utils/app';
import UpgradeToProButton from '@/components/common/UpgradeToProButton';
import { cn } from '@/lib/utils';

// The plans a section the hosted build and Pro add is on, shown with its preview: those of
// `feature`, or of `plan` for a part of it a higher plan has. A build that sells the section on
// terms of its own replaces it with one that says them. `className` restyles the box, as a locked
// dashboard widget lays it over its drawing, and `text` replaces the words, to name that part.
export default function SectionPreviewBanner({
  feature,
  plan = PRO_FEATURE_PLAN[feature],
  text,
  className,
}: {
  feature: ProFeature;
  plan?: ProPlan;
  text?: string;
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
        {text ?? t(`availableOn.${plan}`)}
      </p>
      <UpgradeToProButton feature={feature} label={t('seePlans')} />
    </div>
  );
}
