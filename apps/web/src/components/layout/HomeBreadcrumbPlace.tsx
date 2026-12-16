'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { useSession } from '@/lib/auth-client';
import { useHomeScope } from '@/hooks/useHomeScope';

const linkClass = 'shrink-0 text-muted-foreground hover:text-foreground';

// The team › project crumbs of a page opened from a list under Home (`list`, at `listHref`), or
// the team alone on a page of a team. Each leads to that list with its teams or projects filter
// set to it. The project's `href` is the same list inside the project, so a new tab opens it
// there.
export default function HomeBreadcrumbPlace({
  list,
  listHref,
  team,
  project,
}: {
  list: string;
  listHref: string;
  team: { id: number; name: string };
  project?: { id: number; name: string; href: string };
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const scope = useHomeScope(session?.user.id ?? '', list);
  const separator = (
    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
  );

  return (
    <span className="contents max-md:hidden">
      <Link
        href={listHref}
        onClick={() => scope.only('teamIds', team.id)}
        dir="auto"
        className={`${linkClass} max-w-40 truncate`}
      >
        {team.name}
      </Link>
      {separator}
      {project && (
        <>
          <Link
            href={project.href}
            onNavigate={(e) => {
              e.preventDefault();
              scope.only('projectIds', project.id);
              router.push(listHref);
            }}
            dir="auto"
            className={`${linkClass} max-w-48 truncate`}
          >
            {project.name}
          </Link>
          {separator}
        </>
      )}
    </span>
  );
}
