import { useTranslations } from 'next-intl';
import { holdsMembers } from '@/utils/memberFields';
import { byKey } from '@/utils/messageKey';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { IssueType } from '@/lib/api/endpoints/issueTypes';
import {
  DISPLAY_PROPERTIES,
  customFieldKey,
  isTimelineField,
  offeredDisplayProperties,
  type PropertyKey,
  type ViewSettings,
} from '@/utils/viewSettings';
import type { WorkItemsView } from '@/utils/viewTypes';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import PropertyChip from '@/components/layout/PropertyChip';
import ColumnProperties from '@/components/layout/ColumnProperties';
import DisplaySection from '@/components/layout/DisplaySection';

// The properties an issue shows. On the Kanban they are plain on/off chips for the
// card; on the Table and the Timeline they are the columns, sortable and extendable
// with custom fields.
export default function DisplayPropertiesSection({
  view,
  settings,
  onChange,
  customFields,
  issueTypes,
}: {
  view: WorkItemsView;
  settings: ViewSettings;
  onChange: (patch: Partial<ViewSettings>) => void;
  customFields: CustomField[];
  issueTypes: IssueType[];
}) {
  const t = useTranslations('display');
  const property = byKey(useTranslations('display.properties'));
  const features = useProjectFeatures();

  if (view === 'kanban') {
    const chip = (key: PropertyKey, label: string) => {
      const on = settings.properties.includes(key);
      const toggle = () =>
        onChange({
          properties: on
            ? settings.properties.filter((p) => p !== key)
            : [...settings.properties, key],
        });
      return <PropertyChip key={key} label={label} on={on} onClick={toggle} />;
    };
    return (
      <DisplaySection title={t('sections.cardProperties')}>
        <div className="flex flex-wrap gap-x-1 gap-y-1.5 px-2 pt-1">
          {offeredDisplayProperties(features).map((p) => chip(p, property(p)))}
          {customFields.filter(holdsMembers).map((field) => {
            const type = issueTypes.find((t) => t.id === field.issueTypeId);
            if (field.issueTypeId != null && !type) return null;
            return chip(
              customFieldKey(field.id),
              type ? `${field.name} · ${type.name}` : field.name,
            );
          })}
        </div>
      </DisplaySection>
    );
  }

  // The Timeline's title column always shows the source's mark and the identifier, so it
  // offers neither, and no text or markdown field.
  const timeline = view === 'timeline';
  return (
    <DisplaySection title={t('sections.columns')} hint={t('rows.dragToReorder')}>
      <ColumnProperties
        properties={settings.properties}
        builtins={
          timeline
            ? DISPLAY_PROPERTIES.filter((p) => p !== 'source' && p !== 'id')
            : DISPLAY_PROPERTIES
        }
        customFields={timeline ? customFields.filter(isTimelineField) : customFields}
        issueTypes={issueTypes}
        onChange={(properties) => onChange({ properties })}
      />
    </DisplaySection>
  );
}
