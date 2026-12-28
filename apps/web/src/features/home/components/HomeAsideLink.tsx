import Link from 'next/link';
import type { HomeAsideTab } from '@/utils/homeAsideTabs';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// The link from a tab beside the home lists to the whole of its list.
export default function HomeAsideLink({
  link,
  className,
}: {
  link: HomeAsideTab['link'];
  className?: string;
}) {
  if (!link) return null;
  return (
    <Button asChild variant="ghost" size="sm" className={cn('text-muted-foreground', className)}>
      <Link href={link.href}>{link.label}</Link>
    </Button>
  );
}
