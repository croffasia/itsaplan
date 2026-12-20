import { useTranslations } from 'next-intl';
import type { TimelineScale } from '@/utils/viewSettings';
import { byKey } from '@/utils/messageKey';
import DisplaySection from '@/components/layout/DisplaySection';
import DisplaySegmented from '@/components/layout/DisplaySegmented';
import DisplaySettingsRow from '@/components/layout/DisplaySettingsRow';

const SCALES: TimelineScale[] = ['week', 'month', 'quarter'];

export default function DisplayTimelineRows({
  scale,
  onChange,
}: {
  scale: TimelineScale;
  onChange: (scale: TimelineScale) => void;
}) {
  const t = useTranslations('display.rows');
  const scaleLabel = byKey(useTranslations('display.timelineScales'));
  return (
    <DisplaySection>
      <DisplaySettingsRow label={t('scale')}>
        <DisplaySegmented
          value={scale}
          onChange={onChange}
          options={SCALES.map((value) => ({ value, label: scaleLabel(value) }))}
        />
      </DisplaySettingsRow>
    </DisplaySection>
  );
}
