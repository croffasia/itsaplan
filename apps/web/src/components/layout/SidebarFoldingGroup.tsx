import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';

// A labelled group of the sidebar that folds under its label. The caller keeps whether it is
// open, for as long as it chooses.
export default function SidebarFoldingGroup({
  label,
  open,
  onOpenChange,
  className,
  labelClassName,
  children,
}: {
  label: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
  labelClassName?: string;
  children: ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className="group/collapsible">
      <SidebarGroup className={className}>
        <SidebarGroupLabel
          asChild
          className={cn(
            'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
            labelClassName,
          )}
        >
          <CollapsibleTrigger>
            {label}
            <ChevronRight className="ms-auto transition-transform group-data-[state=open]/collapsible:rotate-90" />
          </CollapsibleTrigger>
        </SidebarGroupLabel>
        <CollapsibleContent>
          <SidebarGroupContent>
            <SidebarMenu>{children}</SidebarMenu>
          </SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  );
}
