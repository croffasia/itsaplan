import type { DocumentPlace } from '@/utils/documentExtensions';
import DocumentsRailIcon from '../DocumentsRailIcon';
import DocumentsRailLink from './DocumentsRailLink';

// The places an edition adds under Home at the top of the rail.
export default function DocumentsRailPlaceLinks({
  places,
  activePlace,
  hrefOf,
}: {
  places: DocumentPlace[];
  activePlace: string | null;
  hrefOf: (slug: string) => string;
}) {
  return places.map((place) => (
    <DocumentsRailLink
      key={place.slug}
      href={hrefOf(place.slug)}
      active={place.slug === activePlace}
      icon={<DocumentsRailIcon icon={null} fallback={<place.icon className="size-3.5" />} />}
      title={place.label}
    />
  ));
}
