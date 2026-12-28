import type { WidgetSettingsProps } from '@/utils/dashboardWidgetKinds';
import WidgetMeasureSelect from './WidgetMeasureSelect';

// Whether the velocity counts issues or story points.
export default function TeamVelocityWidgetSettings({
  widget,
  project,
  onConfigChange,
}: WidgetSettingsProps) {
  const config = widget.config ?? {};
  return <WidgetMeasureSelect project={project} config={config} onConfigChange={onConfigChange} />;
}
