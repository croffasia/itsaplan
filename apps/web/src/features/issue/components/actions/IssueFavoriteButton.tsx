import { Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useIsFavorite } from '@/services/favorites.service';
import { useSetIssueFavorite } from '@/services/issues.service';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// Adds the issue to the signed-in user's favorites, the list behind the rail's star, or removes
// it. The state is read from that list, so the button and the list agree.
export default function IssueFavoriteButton({
  issueId,
  size,
}: {
  issueId: number;
  size: 'icon-xs' | 'icon-sm';
}) {
  const t = useTranslations('issue.favorite');
  const isFavorite = useIsFavorite('issue', issueId);
  const setFavorite = useSetIssueFavorite();
  const favorite = isFavorite ?? false;
  const label = favorite ? t('remove') : t('add');

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          className={cn(
            'text-muted-foreground hover:text-foreground',
            favorite &&
              'text-amber-500 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300',
          )}
          aria-label={label}
          aria-pressed={favorite}
          disabled={isFavorite === undefined || setFavorite.isPending}
          onClick={() => setFavorite.mutate({ id: issueId, favorite: !favorite })}
        >
          <Star className={cn('size-4', favorite && 'fill-current')} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
