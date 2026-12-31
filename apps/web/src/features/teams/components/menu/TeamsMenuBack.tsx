'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useReturnPath } from '@/hooks/useReturnPath';
import { sectionNavIdleClass, sectionNavItemClass } from '@/components/common/page/SectionNav';

const className = cn(sectionNavItemClass, sectionNavIdleClass);

// The first entry of TeamsMenu: back to the menu of the workspace named by `label`, or out
// to the app without one.
export default function TeamsMenuBack({ label, onBack }: { label?: string; onBack?: () => void }) {
  const t = useTranslations('nav');
  const href = useReturnPath();
  const content = (
    <>
      <ArrowLeft className="size-4 shrink-0 rtl:-scale-x-100" />
      <span className="min-w-0 truncate">{label ?? t('backToApp')}</span>
    </>
  );
  return onBack ? (
    <button type="button" onClick={onBack} className={className}>
      {content}
    </button>
  ) : (
    <Link href={href} className={className}>
      {content}
    </Link>
  );
}
