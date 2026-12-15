import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import SidebarFavoriteMenu from '@/components/layout/SidebarFavoriteMenu';

// A pinned board or a favorite initiative in the Favorites group, with a menu to remove it.
export default function SidebarFavoriteLink({
  href,
  icon: Icon,
  label,
  active,
  onRemove,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  active: boolean;
  onRemove: () => void;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={label}>
        <Link href={href}>
          <Icon />
          <span dir="auto">{label}</span>
        </Link>
      </SidebarMenuButton>
      <SidebarFavoriteMenu name={label} onRemove={onRemove} />
    </SidebarMenuItem>
  );
}
