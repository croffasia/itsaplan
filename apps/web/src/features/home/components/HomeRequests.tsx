import { useTranslations } from 'next-intl';
import type { HomeAsideTabProps } from '@/utils/homeAsideTabs';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useMyApprovals } from '@/hooks/useMyApprovals';
import HomeEmpty from './HomeEmpty';
import HomeRequestRow from './HomeRequestRow';

// The newest requests of the workspace's agents that wait for the person.
export default function HomeRequests({ paths }: HomeAsideTabProps) {
  const t = useTranslations('home.requests');
  const { items, isPending } = useMyApprovals();

  if (isPending) return <ListSkeleton rows={5} />;
  if (items.length === 0) return <HomeEmpty text={t('empty')} />;
  return (
    <div className="flex flex-col">
      {items.map((approval) => (
        <HomeRequestRow key={approval.id} approval={approval} paths={paths} />
      ))}
    </div>
  );
}
