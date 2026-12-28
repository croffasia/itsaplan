import { useTranslations } from 'next-intl';

// The names of widget kinds and their groups, messages under `dashboards`. A saved layout is
// stored as an opaque jsonb blob, so its widget type is not guaranteed to have one: it falls
// back to the raw type instead of rendering a key path.
export function useWidgetText() {
  const t = useTranslations('dashboards');
  const or = (key: string, fallback: string) => {
    const known = key as Parameters<typeof t>[0];
    return t.has(known) ? t(known) : fallback;
  };
  return {
    label: (type: string) => or(`widgets.${type}.label`, type),
    description: (type: string) => or(`widgets.${type}.description`, ''),
    group: (group: string) => or(`widgetGroups.${group}`, group),
  };
}
