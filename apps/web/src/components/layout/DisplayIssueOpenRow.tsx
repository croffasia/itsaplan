import { useTranslations } from 'next-intl';
import { byKey } from '@/utils/messageKey';
import { ISSUE_OPEN_MODES, type ViewIssueOpenMode, type ViewSettings } from '@/utils/viewSettings';
import DisplaySection from '@/components/layout/DisplaySection';
import DisplaySettingsRow from '@/components/layout/DisplaySettingsRow';
import DisplaySettingsSelect from '@/components/layout/DisplaySettingsSelect';

export default function DisplayIssueOpenRow({
  mode,
  onChange,
}: {
  mode: ViewIssueOpenMode;
  onChange: (patch: Partial<ViewSettings>) => void;
}) {
  const t = useTranslations('display.rows');
  const modeLabel = byKey(useTranslations('display.issueOpenModes'));
  return (
    <DisplaySection>
      <DisplaySettingsRow label={t('issueOpenMode')}>
        <DisplaySettingsSelect
          value={mode}
          onChange={(v) => onChange({ issueOpenMode: v as ViewIssueOpenMode })}
          options={ISSUE_OPEN_MODES.map((value) => ({ value, label: modeLabel(value) }))}
        />
      </DisplaySettingsRow>
    </DisplaySection>
  );
}
