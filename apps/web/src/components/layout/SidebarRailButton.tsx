import { useEffect, useState, type ComponentProps } from 'react';
import Link from 'next/link';
import { useIconHover } from '@animateicons/react';
import type { AnimatedIcon } from '@/lib/animatedIcon';
import { countBadge } from '@/utils/countBadge';
import { cn } from '@/lib/utils';
import { useSidebarFlyoutSide } from '@/hooks/useSidebarSide';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// A space, a place or a tool on the rail: its icon, named by its tooltip, a count when it has one,
// a dot while something works in it, and a red or yellow dot while something there needs attention
// (`alert`). With `href` it is a link, opened in a new tab when `external`; hovering it plays its
// icon. The tools at the foot of the rail are `small`. A button passes the rest of its props on, so
// it can open a popover; `hideTooltip` keeps the tooltip off while what it opened is showing. Each
// time `play` turns on, the icon plays once, as on hover.
export default function SidebarRailButton({
  icon: Icon,
  label,
  active,
  href,
  external = false,
  onClick,
  badge,
  live = false,
  alert,
  small = false,
  hideTooltip = false,
  play = false,
  iconClassName,
  ...props
}: Omit<ComponentProps<'button'>, 'onClick'> & {
  icon: AnimatedIcon;
  label: string;
  active: boolean;
  href?: string;
  external?: boolean;
  onClick?: () => void;
  badge?: number;
  live?: boolean;
  alert?: 'critical' | 'warning';
  small?: boolean;
  hideTooltip?: boolean;
  play?: boolean;
  iconClassName?: string;
}) {
  const { ref, triggerProps } = useIconHover();
  useEffect(() => {
    if (play) ref.current?.startAnimation();
  }, [play, ref]);
  const side = useSidebarFlyoutSide();
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const className = cn(
    'relative flex items-center justify-center rounded-md text-subtle-foreground transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring',
    small ? 'size-9' : 'size-10',
    active && 'bg-sidebar-accent text-sidebar-accent-foreground',
  );
  const content = (
    <>
      <Icon ref={ref} size={small ? 18 : 20} className={iconClassName} />
      {badge != null && badge > 0 && (
        <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-sidebar-badge px-0.5 text-[10px] font-semibold text-sidebar tabular-nums ring-2 ring-sidebar">
          {countBadge(badge)}
        </span>
      )}
      {live && (
        <span
          aria-hidden
          className="absolute end-1 top-1 size-2 rounded-full bg-emerald-500 ring-2 ring-sidebar"
        />
      )}
      {alert && (
        <span
          aria-hidden
          className={cn(
            'absolute end-1 top-1 size-2 rounded-full ring-2 ring-sidebar',
            alert === 'critical' ? 'bg-destructive' : 'bg-warning',
          )}
        />
      )}
    </>
  );

  return (
    <Tooltip open={tooltipOpen && !hideTooltip} onOpenChange={setTooltipOpen}>
      <TooltipTrigger asChild>
        {href ? (
          <Link
            href={href}
            {...(external && { target: '_blank', rel: 'noreferrer' })}
            onClick={onClick}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            className={className}
            {...triggerProps}
          >
            {content}
          </Link>
        ) : (
          <button
            type="button"
            onClick={onClick}
            aria-label={label}
            aria-pressed={active}
            className={className}
            {...triggerProps}
            {...props}
          >
            {content}
          </button>
        )}
      </TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}
