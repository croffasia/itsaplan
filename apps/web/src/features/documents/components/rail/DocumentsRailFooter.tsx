import type { ReactNode } from 'react';
import type { DocumentPlace } from '@/utils/documentExtensions';
import DocumentsRailFooterLink from './DocumentsRailFooterLink';

// The foot of the rail: what the rail passes in, then the places an edition adds there.
export default function DocumentsRailFooter({
  places,
  activePlace,
  hrefOf,
  children,
}: {
  places: DocumentPlace[];
  activePlace: string | null;
  hrefOf: (slug: string) => string;
  children?: ReactNode;
}) {
  if (!children && places.length === 0) return null;
  return (
    <div className="shrink-0 p-2">
      {children}
      {places.map((place) => (
        <DocumentsRailFooterLink
          key={place.slug}
          href={hrefOf(place.slug)}
          icon={place.icon}
          label={place.label}
          active={place.slug === activePlace}
        />
      ))}
    </div>
  );
}
