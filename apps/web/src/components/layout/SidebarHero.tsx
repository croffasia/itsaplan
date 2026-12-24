import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import EmptyArt from '@/components/common/EmptyArt';

// An empty state of a sidebar panel: a picture, what the panel is missing, and the button that adds
// it for whoever may.
export default function SidebarHero({
  art,
  title,
  text,
  action,
  className,
}: {
  art: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
  className: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-6 text-center group-data-[collapsible=icon]:hidden',
        className,
      )}
    >
      <EmptyArt>{art}</EmptyArt>
      <div className="grid gap-2">
        <p className="text-sm font-semibold text-balance text-foreground">{title}</p>
        <p className="text-[13px] leading-5 text-balance text-muted-foreground">{text}</p>
      </div>
      {action}
    </div>
  );
}
