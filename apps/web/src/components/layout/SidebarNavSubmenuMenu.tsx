import { isValidElement } from 'react';
import Link from 'next/link';
import type { AnimatedIcon } from '@/lib/animatedIcon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import type { SidebarNavSubmenuItem } from '@/components/layout/SidebarNavSubmenu';

// The icon-collapsed form of SidebarNavSubmenu: the items fly out to the side.
export default function SidebarNavSubmenuMenu({
  icon: Icon,
  label,
  items,
}: {
  icon: AnimatedIcon;
  label: string;
  items: SidebarNavSubmenuItem[];
}) {
  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton tooltip={label} isActive={items.some((i) => i.active)}>
            <Icon size={16} className="shrink-0" />
            <span>{label}</span>
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-w-80 min-w-48 rounded-lg" align="start" side="right">
          <DropdownMenuLabel className="text-xs text-muted-foreground">{label}</DropdownMenuLabel>
          {items.map((item) => (
            <DropdownMenuItem key={item.key} asChild className="gap-2">
              <Link href={item.href}>
                {isValidElement(item.icon) ? item.icon : <item.icon />}
                <span dir="auto" className="truncate">
                  {item.label}
                </span>
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}
