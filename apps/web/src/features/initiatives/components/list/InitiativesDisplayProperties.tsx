import { useTranslations } from 'next-intl';
import { byKey } from '@/utils/messageKey';
import DisplaySection from '@/components/layout/DisplaySection';
import PropertyChip from '@/components/layout/PropertyChip';
import type { InitiativeColumn } from '../../utils/initiativesDisplay';

// On/off chips for what each initiative shows, in the order the list offers them. A timeline
// field is named like the column of the same key.
export default function InitiativesDisplayProperties<K extends InitiativeColumn>({
  title,
  offered,
  shown,
  onChange,
}: {
  title: string;
  offered: readonly K[];
  shown: K[];
  onChange: (shown: K[]) => void;
}) {
  const label = byKey(useTranslations('initiatives.columns'));
  const toggle = (key: K) =>
    onChange(
      shown.includes(key)
        ? shown.filter((k) => k !== key)
        : offered.filter((k) => k === key || shown.includes(k)),
    );
  return (
    <DisplaySection title={title}>
      <div className="flex flex-wrap gap-x-1 gap-y-1.5 px-2 pt-1">
        {offered.map((key) => (
          <PropertyChip
            key={key}
            label={label(key)}
            on={shown.includes(key)}
            onClick={() => toggle(key)}
          />
        ))}
      </div>
    </DisplaySection>
  );
}
