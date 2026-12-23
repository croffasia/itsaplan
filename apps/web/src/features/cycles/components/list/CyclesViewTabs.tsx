'use client';

import type { ReactNode } from 'react';
import { ChartColumn, ChartGanttIcon, CirclePlay, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { CyclesTab } from '@/utils/paths';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const ICONS: Record<CyclesTab, LucideIcon> = {
  cycles: CirclePlay,
  timeline: ChartGanttIcon,
  velocity: ChartColumn,
};

// The cycles list tabs, with the open tab's own controls at the end of the row: the cycles
// by status, the cycles on a timeline (under Home only), and the velocity of the finished
// ones. The open one comes from the route, so Radix drives no selection of its own and each
// trigger reports its click. `hidden` keeps the row's place while it is unknown whether there
// are cycles to switch between.
export default function CyclesViewTabs<T extends CyclesTab>({
  tabs,
  tab,
  onSelect,
  actions,
  hidden,
}: {
  tabs: readonly T[];
  tab: T;
  onSelect: (tab: T) => void;
  actions?: ReactNode;
  hidden: boolean;
}) {
  const t = useTranslations('cycles.views');

  return (
    <div className={cn('flex min-w-0 items-center justify-between gap-2', hidden && 'invisible')}>
      <Tabs value={tab} className="min-w-0">
        <TabsList variant="line" className="w-auto overflow-x-auto border-b-0">
          {tabs.map((value) => {
            // Widened from T: the message key and the icon lookup do not type-check on T.
            const key: CyclesTab = value;
            const Icon = ICONS[key];
            return (
              <TabsTrigger
                key={value}
                value={value}
                className="shrink-0 gap-1.5"
                onClick={() => onSelect(value)}
              >
                <Icon className="size-3.5" />
                {t(key)}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}
