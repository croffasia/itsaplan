import type { WidgetSettingsProps } from '@/utils/dashboardWidgetKinds';
import LimitSelect from './LimitSelect';

// How many open initiatives the list shows.
export default function InitiativesWidgetSettings({ widget, onConfigChange }: WidgetSettingsProps) {
  const config = widget.config ?? {};
  return <LimitSelect value={config.limit ?? 10} onChange={(limit) => onConfigChange({ limit })} />;
}
