import { useTranslations } from 'next-intl';
import Avatar from '@/components/common/Avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export interface Watcher {
  id: string;
  name: string;
  image: string | null;
}

// The faces of the first watchers, each named on hover, and how many more there are.
export default function WatcherStack({
  watchers,
  viewerId,
}: {
  watchers: Watcher[];
  viewerId: string | null;
}) {
  const t = useTranslations('issue.watchers');
  if (watchers.length === 0) return null;

  return (
    <span className="flex items-center -space-x-1.5 rtl:space-x-reverse">
      {watchers.slice(0, 4).map((watcher) => (
        <Tooltip key={watcher.id}>
          <TooltipTrigger asChild>
            <Avatar
              name={watcher.name}
              image={watcher.image}
              className="size-5 ring-2 ring-card transition-transform hover:z-10 hover:scale-110"
            />
          </TooltipTrigger>
          <TooltipContent>
            {watcher.id === viewerId ? t('you', { name: watcher.name }) : watcher.name}
          </TooltipContent>
        </Tooltip>
      ))}
      {watchers.length > 4 && (
        <span className="relative z-10 flex size-5 items-center justify-center rounded-full bg-muted text-[10px] ring-2 ring-card">
          +{watchers.length - 4}
        </span>
      )}
    </span>
  );
}
