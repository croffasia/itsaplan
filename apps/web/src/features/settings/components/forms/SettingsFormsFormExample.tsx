'use client';

import { ClipboardList, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import SettingsFormsExampleForm from './SettingsFormsExampleForm';
import SettingsFormsExamplePane from './SettingsFormsExamplePane';
import SettingsFormsExampleRequest from './SettingsFormsExampleRequest';
import SettingsFormsProNote from './SettingsFormsProNote';

// A form as a sender fills it in, beside the request it makes in the project.
export default function SettingsFormsFormExample() {
  const t = useTranslations('sections.previews.forms');
  const tChannels = useTranslations('sections.channels');
  const requests = useSettingsSectionText()('forms').label;

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <SettingsFormsExamplePane
        icon={FileText}
        title={tChannels('types.form')}
        hint={t('channelsHint')}
        note={<SettingsFormsProNote>{t('publicLocked')}</SettingsFormsProNote>}
      >
        <SettingsFormsExampleForm />
      </SettingsFormsExamplePane>
      <SettingsFormsExamplePane icon={ClipboardList} title={requests} hint={t('queueHint')}>
        <SettingsFormsExampleRequest />
      </SettingsFormsExamplePane>
    </div>
  );
}
