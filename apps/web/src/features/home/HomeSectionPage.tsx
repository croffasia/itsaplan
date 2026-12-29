'use client';

import { notFound } from 'next/navigation';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';

// A place under Home without a route of its own (Requests, Workflows, or one a hosted build
// adds), at /<ws>/-/<slug>.
// A link straight to one waits while the build still loads what decides its places. The tab is
// named after the place until its page names what it shows.
export default function HomeSectionPage({ slug }: { slug: string }) {
  const { sections, pending } = useHomeNavSections();
  const section = sections.find((one) => one.slug === slug);
  useDocumentTitle(section?.label ?? null, 'section');
  const Component = section?.Component;
  if (Component) return <Component />;
  if (pending) return null;
  notFound();
}
