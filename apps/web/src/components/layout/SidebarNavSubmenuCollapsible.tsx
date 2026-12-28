import { isValidElement } from 'react';
import Link from 'next/link';
import { useIconHover } from '@animateicons/react';
import { ChevronRight } from 'lucide-react';
import type { AnimatedIcon } from '@/lib/animatedIcon';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '@/components/ui/sidebar';
import type { SidebarNavSubmenuItem } from '@/components/layout/SidebarNavSubmenu';

// The expanded form of SidebarNavSubmenu. It starts open when the current page is
// one of its items, so a reload keeps the sub-list visible.
export default function SidebarNavSubmenuCollapsible({
  icon: Icon,
  label,
  items,
}: {
  icon: AnimatedIcon;
  label: string;
  items: SidebarNavSubmenuItem[];
}) {
  const { ref, triggerProps } = useIconHover();
  return (
    <Collapsible asChild defaultOpen={items.some((i) => i.active)} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton isActive={items.some((i) => i.active)} {...triggerProps}>
            <Icon ref={ref} size={16} className="shrink-0" />
            <span>{label}</span>
            <ChevronRight className="ms-auto transition-transform group-data-[state=open]/collapsible:rotate-90" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {items.map((item) => (
              <SidebarMenuSubItem key={item.key}>
                <SidebarMenuSubButton asChild isActive={item.active}>
                  <Link href={item.href}>
                    {isValidElement(item.icon) ? item.icon : <item.icon />}
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}
