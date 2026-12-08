'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { accountPath, ACCOUNT_SECTION_GROUPS } from '@/utils/accountSections';
import { useAccountSectionLabel } from '@/hooks/useSectionLabels';
import { activeNavItem, SectionNav } from '@/components/common/page/SectionNav';

// The account pages in the groups the user menu lists them, a rule between groups.
export default function AccountSectionNav() {
  const t = useTranslations('meta.screens');
  const sectionLabel = useAccountSectionLabel();
  const pathname = usePathname();
  const groups = ACCOUNT_SECTION_GROUPS.map((group) =>
    group.map(({ slug, icon }) => ({
      id: slug,
      label: sectionLabel(slug),
      icon,
      href: accountPath(slug),
    })),
  );
  // Null outside the app router, as in a component test.
  const activeId = pathname ? (activeNavItem(groups.flat(), pathname)?.id ?? null) : null;

  return (
    <div className="divide-y">
      {groups.map((sections) => (
        <SectionNav
          key={sections[0].id}
          sections={sections}
          activeId={activeId}
          label={t('account')}
          className="py-2 first:pt-0 last:pb-0"
        />
      ))}
    </div>
  );
}
