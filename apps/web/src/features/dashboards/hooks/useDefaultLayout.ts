import { useTranslations } from 'next-intl';
import { defaultDashboardLayout, type DashboardLayout } from '@/utils/dashboardWidgets';

// The layout a new dashboard starts with, its tiles named in the reader's language.
export function useDefaultLayout(): DashboardLayout {
  const t = useTranslations('dashboards.defaultWidgets');
  return defaultDashboardLayout((key) => t(key));
}
