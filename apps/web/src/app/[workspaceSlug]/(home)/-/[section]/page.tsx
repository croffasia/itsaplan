'use client';

import { useParams } from 'next/navigation';
import HomeSectionPage from '@/features/home/HomeSectionPage';

export default function Page() {
  const { section } = useParams<{ section: string }>();
  return <HomeSectionPage slug={section} />;
}
