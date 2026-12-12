import { ChevronRight } from 'lucide-react';

// A narrow screen keeps only the last crumb, so the separator hides there too.
export default function DocumentCrumbSeparator() {
  return (
    <ChevronRight
      className="size-3.5 shrink-0 text-muted-foreground/60 max-md:hidden rtl:rotate-180"
      aria-hidden
    />
  );
}
