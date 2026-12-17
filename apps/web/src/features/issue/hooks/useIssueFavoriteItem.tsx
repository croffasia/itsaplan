import { Star, StarOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useIsFavorite } from '@/services/favorites.service';
import { useSetIssueFavorite } from '@/services/issues.service';
import type { IssueActionItem } from '../components/actions/IssueActionsMenu';

// Adding the issue to the favorites or taking it off, as an item of the actions menu. Null
// until the favorites are known.
export function useIssueFavoriteItem(issueId: number): IssueActionItem | null {
  const t = useTranslations('issue.favorite');
  const isFavorite = useIsFavorite('issue', issueId);
  const setFavorite = useSetIssueFavorite();
  if (isFavorite === undefined) return null;
  return {
    key: 'favorite',
    label: isFavorite ? t('remove') : t('add'),
    icon: isFavorite ? <StarOff className="size-4" /> : <Star className="size-4" />,
    run: () => setFavorite.mutate({ id: issueId, favorite: !isFavorite }),
    disabled: setFavorite.isPending,
  };
}
