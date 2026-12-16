'use client';

import { useTranslations } from 'next-intl';
import type { DocumentSpace } from '@/lib/api/endpoints/documents';
import type { DocumentHomeCard } from '../../utils/documentHome';
import DocumentsHomeCard from '../home/DocumentsHomeCard';

// The pinned pages of every space, space by space in each one's own order. They are ordered and
// unpinned on the space's Docs.
export default function DocumentsWorkspacePinned({
  cards,
  keyOf,
}: {
  cards: DocumentHomeCard[];
  keyOf: (space: DocumentSpace) => string;
}) {
  const t = useTranslations('documents');
  if (cards.length === 0) return null;

  return (
    <section aria-labelledby="documents-home-pinned" className="@container">
      <h2 id="documents-home-pinned" className="mb-3 text-[13px] font-medium text-muted-foreground">
        {t('pinnedPages')}
      </h2>
      <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
        {cards.map((card) => (
          <DocumentsHomeCard
            key={card.page.id}
            spaceKey={keyOf(card.page)}
            card={card}
            draggable={false}
            menu={null}
          />
        ))}
      </div>
    </section>
  );
}
