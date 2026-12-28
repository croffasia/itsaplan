import { ChartGanttIcon } from '@animateicons/react/lucide/chart-gantt-icon';
import { TableIcon } from '@animateicons/react/lucide/table-icon';
import { SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { InitiativesView } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import DisplaySegmented from '@/components/layout/DisplaySegmented';
import DisplayTimelineRows from '@/components/layout/DisplayTimelineRows';
import {
  INITIATIVE_COLUMNS,
  INITIATIVE_TIMELINE_FIELDS,
  type InitiativesDisplay,
} from '../../utils/initiativesDisplay';
import InitiativesDisplayProperties from './InitiativesDisplayProperties';
import InitiativesDisplayRows from './InitiativesDisplayRows';

const LAYOUTS = [
  { value: 'table', icon: TableIcon },
  { value: 'timeline', icon: ChartGanttIcon },
] as const;

// The Display menu of a list of initiatives: the layout switcher, the timeline's zoom, the
// grouping and the order of both layouts, and what the current layout shows.
export default function InitiativesDisplayMenu({
  view,
  onView,
  display,
  onChange,
}: {
  view: InitiativesView;
  onView: (view: InitiativesView) => void;
  display: InitiativesDisplay;
  onChange: (patch: Partial<InitiativesDisplay>) => void;
}) {
  const t = useTranslations('display');
  const tLayout = useTranslations('display.layouts');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-9 gap-1.5 text-muted-foreground">
          <SlidersHorizontal className="size-4" />
          {t('title')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-88 overflow-y-auto p-2">
        <DisplaySegmented
          value={view}
          onChange={onView}
          options={LAYOUTS.map(({ value, icon }) => ({ value, icon, label: tLayout(value) }))}
        />
        <div>
          {view === 'timeline' && (
            <DisplayTimelineRows scale={display.scale} onChange={(scale) => onChange({ scale })} />
          )}
          <InitiativesDisplayRows display={display} onChange={onChange} />
          {view === 'table' ? (
            <InitiativesDisplayProperties
              title={t('sections.columns')}
              offered={INITIATIVE_COLUMNS}
              shown={display.columns}
              onChange={(columns) => onChange({ columns })}
            />
          ) : (
            <InitiativesDisplayProperties
              title={t('sections.properties')}
              offered={INITIATIVE_TIMELINE_FIELDS}
              shown={display.timelineFields}
              onChange={(timelineFields) => onChange({ timelineFields })}
            />
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
