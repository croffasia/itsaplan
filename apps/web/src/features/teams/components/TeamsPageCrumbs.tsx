import { ChevronRight } from 'lucide-react';

// The header title of the teams page on a narrow screen: the team or the workspace, then the
// section open in it.
export default function TeamsPageCrumbs({ place, section }: { place: string; section?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-sm">
      <span dir="auto" className="truncate text-muted-foreground">
        {place}
      </span>
      {section && (
        <>
          <ChevronRight
            className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
            aria-hidden
          />
          <span className="shrink-0 font-medium">{section}</span>
        </>
      )}
    </div>
  );
}
