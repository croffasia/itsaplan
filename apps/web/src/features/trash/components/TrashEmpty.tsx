import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';
import type { TrashKind } from '@/lib/api/endpoints/trash';

export default function TrashEmpty({ filter }: { filter: TrashKind | 'all' }) {
  const t = useTranslations('trash');
  const filtered = filter !== 'all';
  return (
    <EmptyState
      art={<EmptyArtIcon icon={Trash2} cx={100} cy={60} size={22} />}
      title={t(filtered ? 'emptyFilteredTitle' : 'emptyTitle')}
      description={t(filtered ? 'emptyFilteredDescription' : 'emptyDescription')}
    />
  );
}
