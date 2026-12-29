import { useTranslations } from 'next-intl';
import type { ViewSettings } from '@/utils/viewSettings';
import type { WorkItemsView } from '@/utils/viewTypes';
import DisplaySection from '@/components/layout/DisplaySection';
import DisplayToggleRow from '@/components/layout/DisplayToggleRow';

export default function DisplayShowRows({
  view,
  settings,
  onChange,
}: {
  view: WorkItemsView;
  settings: ViewSettings;
  onChange: (patch: Partial<ViewSettings>) => void;
}) {
  const t = useTranslations('display');
  return (
    <DisplaySection title={t('sections.show')}>
      {settings.group !== 'none' && (
        <DisplayToggleRow
          label={view === 'kanban' ? t('rows.emptyColumns') : t('rows.emptyGroups')}
          checked={settings.showEmptyGroups}
          onCheckedChange={(showEmptyGroups) => onChange({ showEmptyGroups })}
        />
      )}
      {settings.group !== 'none' && (settings.subgroup !== 'none' || settings.parentSwimlanes) && (
        <DisplayToggleRow
          label={t('rows.separateGroups')}
          checked={settings.separateGroups}
          onCheckedChange={(separateGroups) => onChange({ separateGroups })}
        />
      )}
      {(view === 'kanban' || view === 'table') && (
        <DisplayToggleRow
          label={t('rows.imagePreviews')}
          checked={settings.showImagePreviews}
          onCheckedChange={(showImagePreviews) => onChange({ showImagePreviews })}
        />
      )}
      <DisplayToggleRow
        label={t('rows.links')}
        checked={settings.showLinks}
        onCheckedChange={(showLinks) => onChange({ showLinks })}
      />
    </DisplaySection>
  );
}
