import type { ComponentType } from 'react';
import { SectionPreviewBanner } from '@/cloud';
import { SECTION_PREVIEW_CONTENT_CLASS } from '@/components/common/page/SectionPreview';
import { cn } from '@/lib/utils';
import type { ProFeature, ProPlan } from '@/utils/app';
import type { LockedWidgetType } from '../utils/widgetPreviews';
import WidgetMockCompare from './mocks/WidgetMockCompare';
import WidgetMockCycleTime from './mocks/WidgetMockCycleTime';
import WidgetMockFigures from './mocks/WidgetMockFigures';
import WidgetMockFlow from './mocks/WidgetMockFlow';
import WidgetMockForecast from './mocks/WidgetMockForecast';
import WidgetMockRoadmap from './mocks/WidgetMockRoadmap';
import WidgetMockStuck from './mocks/WidgetMockStuck';
import WidgetMockTable from './mocks/WidgetMockTable';
import WidgetMockTime from './mocks/WidgetMockTime';

const MOCKS: Record<LockedWidgetType, ComponentType> = {
  report_figures: WidgetMockFigures,
  report_compare: WidgetMockCompare,
  report_flow: WidgetMockFlow,
  report_cycle_time: WidgetMockCycleTime,
  report_stuck: WidgetMockStuck,
  report_time: WidgetMockTime,
  report_table: WidgetMockTable,
  report_forecast: WidgetMockForecast,
  roadmap: WidgetMockRoadmap,
};

// A saved widget of a kind another edition has: the widget drawn with sample data, faded, so
// the dashboard keeps its look, under the note on the plans that have it. A kind with no
// drawing shows the note alone.
export default function WidgetLocked({
  type,
  feature,
  plan,
}: {
  type: string;
  feature: ProFeature;
  plan?: ProPlan;
}) {
  const Mock = MOCKS[type as LockedWidgetType] as ComponentType | undefined;
  return (
    <div className="relative h-full overflow-hidden">
      {Mock && (
        <div
          aria-hidden
          className={cn(SECTION_PREVIEW_CONTENT_CLASS, 'absolute inset-0 flex flex-col opacity-50')}
        >
          <Mock />
        </div>
      )}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,var(--background)_20%,transparent_80%)]" />
      <div className="relative flex h-full items-center justify-center p-4">
        <SectionPreviewBanner
          feature={feature}
          plan={plan}
          className="flex-col justify-center gap-3 border-0 bg-background/85 px-5 py-4 text-center shadow-lg backdrop-blur-sm"
        />
      </div>
    </div>
  );
}
