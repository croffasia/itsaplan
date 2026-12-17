'use client';

import { notFound, useParams } from 'next/navigation';
import { useDocumentPlaces } from '@/cloud';
import { useShellRoute } from '@/hooks/useShellRoute';
import type { DocumentScope } from '@/utils/documentExtensions';

// A place an edition adds to Docs, at docs/-/<slug>. A link straight to one waits for the
// edition's places before it calls the place unknown.
export default function DocumentsPlacePage({ kind }: { kind: DocumentScope['kind'] }) {
  const projectKey = useShellRoute().projectKey ?? '';
  const slug = useParams<{ place: string }>().place;
  const scope: DocumentScope = kind === 'project' ? { kind, projectKey } : { kind };
  const { places, pending } = useDocumentPlaces(scope);
  const place = places.find((one) => one.slug === slug);
  if (place) return <place.Component />;
  if (pending) return null;
  notFound();
}
