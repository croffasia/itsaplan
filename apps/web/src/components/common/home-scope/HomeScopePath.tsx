import { ChevronRight } from 'lucide-react';

// A muted line of names over a row of a list across projects: the workspace and the team of
// its project, those of them that tell the projects apart.
export default function HomeScopePath({ names }: { names: string[] }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1 text-xs text-muted-foreground">
      {names.map((name, at) => (
        <span key={at} className="flex min-w-0 items-center gap-1">
          {at > 0 && <ChevronRight className="size-3 shrink-0 rtl:rotate-180" />}
          <span className="truncate">{name}</span>
        </span>
      ))}
    </span>
  );
}
