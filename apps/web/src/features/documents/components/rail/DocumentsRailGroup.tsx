import type { ReactNode } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import DocumentIconButton from '../DocumentIconButton';

// A labelled group of the rail. With `href` its label opens the group's own page.
export default function DocumentsRailGroup({
  label,
  icon,
  href,
  active = false,
  create,
  children,
}: {
  label: string;
  icon?: ReactNode;
  href?: string;
  active?: boolean;
  create?: { label: string; title: string; disabled: boolean; onClick: () => void };
  children: ReactNode;
}) {
  const title = (
    <>
      {icon}
      <span className="min-w-0 truncate" dir="auto">
        {label}
      </span>
    </>
  );
  return (
    <section className="group/rail mt-4">
      <h3 className="flex h-7 items-center gap-1.5 ps-6.5 pe-1 text-xs font-medium text-muted-foreground">
        {href ? (
          <Link
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-w-0 items-center gap-1.5 rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60',
              active && 'text-foreground',
            )}
          >
            {title}
          </Link>
        ) : (
          title
        )}
        {create && (
          <DocumentIconButton
            label={create.title}
            aria-label={create.label}
            disabled={create.disabled}
            className="ms-auto size-5.5 opacity-0 group-hover/rail:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 [&_svg:not([class*='size-'])]:size-3.5"
            onClick={create.onClick}
          >
            <Plus />
          </DocumentIconButton>
        )}
      </h3>
      {children}
    </section>
  );
}
