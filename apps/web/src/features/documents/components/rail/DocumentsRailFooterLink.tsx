import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function DocumentsRailFooterLink({
  href,
  icon: Icon,
  label,
  count = null,
  active,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  count?: number | null;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-8 items-center gap-2.5 rounded-md ps-6.5 pe-2 text-sm text-muted-foreground transition-colors duration-100 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60',
        active && 'bg-accent font-medium text-foreground',
      )}
    >
      <Icon className="size-4 shrink-0" />
      {label}
      {count !== null && <span className="ms-auto text-xs tabular-nums">{count}</span>}
    </Link>
  );
}
