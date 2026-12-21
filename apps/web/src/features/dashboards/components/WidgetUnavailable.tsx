import { useTranslations } from 'next-intl';
import type { ProFeature, ProPlan } from '@/utils/app';
import WidgetEmpty from './widgets/WidgetEmpty';
import WidgetLocked from './WidgetLocked';

// A saved widget this build cannot show: one of a kind another edition has (`feature`, on
// `plan`), or one it does not know, as a layout an API client wrote can hold.
export default function WidgetUnavailable({
  type,
  feature,
  plan,
}: {
  type: string;
  feature?: ProFeature;
  plan?: ProPlan;
}) {
  const t = useTranslations('dashboards');
  if (!feature) return <WidgetEmpty>{t('unknownWidget')}</WidgetEmpty>;
  return <WidgetLocked type={type} feature={feature} plan={plan} />;
}
