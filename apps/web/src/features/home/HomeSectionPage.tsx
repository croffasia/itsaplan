'use client';

import { notFound } from 'next/navigation';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';

// A place under Home without a route of its own: one the hosted build adds, at /<ws>/-/<slug>.
// A link straight to one waits while the build still loads what decides its places.
export default function HomeSectionPage({ slug }: { slug: string }) {
  const { sections, pending } = useHomeNavSections();
  const Component = sections.find((section) => section.slug === slug)?.Component;
  if (Component) return <Component />;
  if (pending) return null;
  notFound();
}
