'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { godPath } from '@/utils/paths';
import { GOD_SECTIONS } from '@/utils/godSections';
import { useGodSectionOn } from '@/hooks/useGodSectionOn';

// /god has no page of its own: it opens the first section that is on.
export default function Page() {
  const router = useRouter();
  const sectionOn = useGodSectionOn();
  const first = sectionOn && GOD_SECTIONS.find((section) => sectionOn(section.slug));
  useEffect(() => {
    if (first) router.replace(godPath(first.slug));
  }, [first, router]);
  return null;
}
