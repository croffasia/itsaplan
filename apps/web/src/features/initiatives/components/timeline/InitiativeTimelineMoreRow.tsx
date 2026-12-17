import { useTranslations } from 'next-intl';
import { TIMELINE_ROW_H } from '@/utils/timelineTrack';
import { Button } from '@/components/ui/button';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { TimelineRowShell } from '@/components/common/timeline/TimelineRowShell';

// The last row of a group while the server holds more of its initiatives.
export default function InitiativeTimelineMoreRow({
  track,
  loading,
  onMore,
}: {
  track: TimelineTrack;
  loading: boolean;
  onMore: () => void;
}) {
  const t = useTranslations('initiatives');
  return (
    <TimelineRowShell
      track={track}
      height={TIMELINE_ROW_H}
      labelClassName="items-center px-1.5"
      label={
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-muted-foreground"
          disabled={loading}
          onClick={onMore}
        >
          {t('showMore')}
        </Button>
      }
    />
  );
}
