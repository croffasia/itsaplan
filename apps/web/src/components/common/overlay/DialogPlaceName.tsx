import { useContext, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { ShellCtx } from '@/context/shellContext';
import type { DialogPlace } from '@/utils/dialogPlace';
import TeamMark from '@/components/common/TeamMark';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// The team, or the team and the project, named in a dialog's header. On a project's own pages the
// sidebar names the team, so only its mark stands before the project, unless `full`. When both
// names do not fit, the team's is cut first, then only its mark stays, as on a phone, then the
// project's is cut. The tooltip with both names opens only when a part of them is hidden.
export default function DialogPlaceName({
  team,
  project,
  full = false,
}: DialogPlace & { full?: boolean }) {
  const markOnly = useContext(ShellCtx)?.home === false && !full;
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const hidesPart = () =>
    (markOnly && project !== undefined) ||
    [...(ref.current?.querySelectorAll('[data-part]') ?? [])].some(
      (el) =>
        el.clientWidth === 0 ||
        el.scrollWidth > el.clientWidth ||
        el.scrollHeight > el.clientHeight,
    );

  return (
    <Tooltip open={open} onOpenChange={(next) => setOpen(next && hidesPart())}>
      <TooltipTrigger asChild>
        <span ref={ref} className="flex min-w-0 items-center gap-2 leading-5">
          <TeamMark name={team.name} image={team.image} className="size-4.5 text-[8px]" />
          {project === undefined ? (
            <span data-part dir="auto" className="truncate">
              {team.name}
            </span>
          ) : (
            <>
              {!markOnly && (
                <>
                  {/* One line high, so a name left with no room for even a letter and the ellipsis
                      wraps out of sight. */}
                  <span
                    data-part
                    className="flex h-5 min-w-0 shrink-9999 flex-wrap overflow-hidden max-md:hidden"
                  >
                    <span className="h-5" />
                    <span data-part dir="auto" className="max-w-max grow basis-6 truncate">
                      {team.name}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden
                    className="size-3.5 shrink-0 text-subtle-foreground max-md:hidden rtl:rotate-180"
                  />
                </>
              )}
              <span data-part dir="auto" className="min-w-0 truncate">
                {project}
              </span>
            </>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-sm wrap-anywhere">
        <bdi>{team.name}</bdi>
        {project !== undefined && (
          <>
            {' › '}
            <bdi>{project}</bdi>
          </>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
