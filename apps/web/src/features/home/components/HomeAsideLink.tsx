import Link from 'next/link';
import type { HomeAsideTab } from '@/utils/homeAsideTabs';
import { Button } from '@/components/ui/button';

// The link from a tab beside the home lists to the whole of its list.
export default function HomeAsideLink({ link }: { link: HomeAsideTab['link'] }) {
  if (!link) return null;
  return (
    <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
      <Link href={link.href}>{link.label}</Link>
    </Button>
  );
}
