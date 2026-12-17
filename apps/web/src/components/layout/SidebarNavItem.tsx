import Link from 'next/link';
import { useIconHover } from '@animateicons/react';
import type { AnimatedIcon } from '@/lib/animatedIcon';
import { SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';

// A single sidebar link; hovering it plays its icon.
export default function SidebarNavItem({
  href,
  icon: Icon,
  label,
  active,
  badge,
}: {
  href: string;
  icon: AnimatedIcon;
  label: string;
  active: boolean;
  badge?: number;
}) {
  const { ref, triggerProps } = useIconHover();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={label} {...triggerProps}>
        <Link href={href}>
          <Icon ref={ref} size={16} className="shrink-0" />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
      {badge != null && badge > 0 && (
        <SidebarMenuBadge className="text-sidebar-accent-foreground">{badge}</SidebarMenuBadge>
      )}
    </SidebarMenuItem>
  );
}
