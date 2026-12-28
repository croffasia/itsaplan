import { useTranslations } from 'next-intl';
import {
  INITIATIVE_GROUPINGS,
  INITIATIVE_SORTS,
  type InitiativeGrouping,
  type InitiativeSort,
} from '@/lib/api/endpoints/initiatives';
import DisplayOrderingRow from '@/components/layout/DisplayOrderingRow';
import DisplaySection from '@/components/layout/DisplaySection';
import DisplaySettingsRow from '@/components/layout/DisplaySettingsRow';
import DisplaySettingsSelect from '@/components/layout/DisplaySettingsSelect';
import DisplayToggleRow from '@/components/layout/DisplayToggleRow';
import type { InitiativesDisplay } from '../../utils/initiativesDisplay';

// The grouping and the order of a list of initiatives. Only a status or a priority list can
// have empty groups, so only those offer to show them.
export default function InitiativesDisplayRows({
  display,
  onChange,
}: {
  display: InitiativesDisplay;
  onChange: (patch: Partial<InitiativesDisplay>) => void;
}) {
  const t = useTranslations('initiatives');
  const tDisplay = useTranslations('display');
  const groupingLabel = (grouping: InitiativeGrouping) => {
    if (grouping === 'none') return tDisplay('groupFields.none');
    return t(`columns.${grouping === 'label' ? 'labels' : grouping}`);
  };
  const sortLabel: Record<InitiativeSort, string> = {
    targetDate: t('dates.target'),
    startDate: t('dates.start'),
    priority: t('columns.priority'),
    title: t('columns.name'),
    owner: t('columns.owner'),
    createdAt: tDisplay('sortFields.created'),
    updatedAt: tDisplay('sortFields.updated'),
  };
  const canBeEmpty = display.grouping === 'status' || display.grouping === 'priority';

  return (
    <>
      <DisplaySection title={tDisplay('sections.rows')}>
        <DisplaySettingsRow label={tDisplay('rows.grouping')}>
          <DisplaySettingsSelect
            value={display.grouping}
            onChange={(grouping) => onChange({ grouping: grouping as InitiativeGrouping })}
            options={INITIATIVE_GROUPINGS.map((value) => ({ value, label: groupingLabel(value) }))}
          />
        </DisplaySettingsRow>
        <DisplayOrderingRow
          sort={display.sort}
          options={INITIATIVE_SORTS.map((value) => ({ value, label: sortLabel[value] }))}
          onChange={(sort) => onChange({ sort })}
        />
      </DisplaySection>
      {display.grouping !== 'none' && (
        <DisplaySection title={tDisplay('sections.show')}>
          {canBeEmpty && (
            <DisplayToggleRow
              label={tDisplay('rows.emptyGroups')}
              checked={display.emptyGroups}
              onCheckedChange={(emptyGroups) => onChange({ emptyGroups })}
            />
          )}
          <DisplayToggleRow
            label={tDisplay('rows.separateGroups')}
            checked={display.separate}
            onCheckedChange={(separate) => onChange({ separate })}
          />
        </DisplaySection>
      )}
    </>
  );
}
