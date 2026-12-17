'use client';

import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';

const QUESTIONS = [
  { width: '55%', tall: true },
  { width: '30%', tall: false },
];

// The name and the email are asked on every form, before its own questions.
export default function SettingsFormsPreviewForm() {
  const t = useTranslations('sections.previews.forms');

  return (
    <div className="mx-auto max-w-md space-y-5 rounded-lg bg-card p-6 shadow-sm">
      <div className="space-y-2.5">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-3 w-4/5" />
      </div>
      {[t('name'), t('email')].map((label) => (
        <div key={label} className="space-y-1.5">
          <div className="text-sm font-medium">{label}</div>
          <Skeleton className="h-9" />
        </div>
      ))}
      {QUESTIONS.map(({ width, tall }) => (
        <div key={width} className="space-y-1.5">
          <Skeleton className="h-3.5" style={{ width }} />
          <Skeleton className={tall ? 'h-20' : 'h-9'} />
        </div>
      ))}
      <Skeleton className="h-9 w-24" />
    </div>
  );
}
