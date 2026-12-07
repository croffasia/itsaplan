'use client';

import { useTranslations } from 'next-intl';
import { BrandMark, useBrand } from '@/cloud';

// Branded panel shown beside the form on wide screens, in place of an external
// image — self-contained, no asset. BrandCardPage places it; the subtitle differs per
// screen.
export default function BrandPanel({ subtitle }: { subtitle?: string }) {
  const t = useTranslations('common');
  const brand = useBrand();
  return (
    <div className="relative hidden flex-col items-center justify-center gap-3 bg-primary text-primary-foreground md:flex">
      {brand.mark && <BrandMark className="size-12" />}
      <span className="text-lg font-semibold">{brand.name}</span>
      <p className="max-w-[16rem] text-center text-sm text-primary-foreground/70">
        {subtitle ?? t('brandSubtitle')}
      </p>
    </div>
  );
}
