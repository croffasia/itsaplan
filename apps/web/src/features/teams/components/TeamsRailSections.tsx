'use client';

import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { SectionNav, type SectionNavItem } from '@/components/common/page/SectionNav';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export interface TeamsRailGroup {
  key: string;
  // Left out for a rail of one group, which its title names.
  label?: string;
  items: SectionNavItem[];
}

// A section rail of the teams page: its title, then its sections under the labels of their
// groups. A group with no section is left out. Collapsed, the rail shows the icons only,
// with a gap between the groups. Without `onToggleCollapsed` it does not collapse.
export default function TeamsRailSections({
  title,
  groups,
  activeId,
  collapsed = false,
  onToggleCollapsed,
}: {
  title: string;
  groups: TeamsRailGroup[];
  activeId: string | null;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const t = useTranslations('teams.sections');
  const toggleLabel = collapsed ? t('expand') : t('collapse');
  const toggle = onToggleCollapsed && (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          onClick={onToggleCollapsed}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4 rtl:-scale-x-100" />
          ) : (
            <PanelLeftClose className="size-4 rtl:-scale-x-100" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{toggleLabel}</TooltipContent>
    </Tooltip>
  );

  return (
    <div className="space-y-2">
      {collapsed ? (
        <div className="flex w-8 justify-center">{toggle}</div>
      ) : (
        <div className="flex items-center gap-2 px-2">
          <h2
            dir="auto"
            className={cn(
              'min-w-0 truncate',
              toggle
                ? 'text-xs font-medium tracking-wide text-muted-foreground uppercase'
                : 'text-[15px] font-semibold',
            )}
          >
            {title}
          </h2>
          {toggle && <div className="ms-auto">{toggle}</div>}
        </div>
      )}
      <div className={collapsed ? 'space-y-3' : 'space-y-4'}>
        {groups
          .filter((group) => group.items.length > 0)
          .map((group) => (
            <div key={group.key} className="space-y-1">
              {group.label && !collapsed && (
                <h3 className="px-2 text-xs text-muted-foreground">{group.label}</h3>
              )}
              <SectionNav
                sections={group.items}
                activeId={activeId}
                label={group.label ?? title}
                collapsed={collapsed}
              />
            </div>
          ))}
      </div>
    </div>
  );
}
