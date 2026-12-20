import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Pill } from '@/components/common/fields/Pill';
import WatcherStack, { type Watcher } from './WatcherStack';

// The viewer's own Watch or Unwatch, with who watches next to it.
export default function WatchToggle({
  watching,
  watchers,
  viewerId,
  disabled,
  onToggle,
}: {
  watching: boolean;
  watchers: Watcher[];
  viewerId: string | null;
  disabled: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('issue.watchers');

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Both the label and the icon name the action the click performs, not the
          current state: the crossed-out eye goes with Unwatch. The state is what
          the stack of watchers next to it shows. */}
      <Pill active={watching} disabled={!viewerId || disabled} onClick={onToggle}>
        {watching ? <EyeOff /> : <Eye />}
        {watching ? t('unwatch') : t('watch')}
      </Pill>
      {watchers.length > 0 ? (
        <span
          className="flex h-7 items-center px-1"
          role="group"
          aria-label={t('watchingCount', { count: watchers.length })}
        >
          <WatcherStack watchers={watchers} viewerId={viewerId} />
          <span className="sr-only">{watchers.map((watcher) => watcher.name).join(', ')}</span>
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">
          {t('watchingCount', { count: watchers.length })}
        </span>
      )}
    </div>
  );
}
