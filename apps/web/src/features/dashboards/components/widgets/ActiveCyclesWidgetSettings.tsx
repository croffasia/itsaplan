import type { WidgetSettingsProps } from '@/utils/dashboardWidgetKinds';
import WidgetProjectSelect from './WidgetProjectSelect';

// On a Home dashboard, the cycles of which projects the widget follows.
export default function ActiveCyclesWidgetSettings({
  widget,
  project,
  onConfigChange,
}: WidgetSettingsProps) {
  const config = widget.config ?? {};
  return <WidgetProjectSelect project={project} config={config} onConfigChange={onConfigChange} />;
}
