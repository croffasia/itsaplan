'use client';

import { useTranslations } from 'next-intl';
import SettingsFormsExampleField from './SettingsFormsExampleField';
import { EXAMPLE_SENDER } from './exampleSender';

// The name and the email are asked on every form, before its own questions.
export default function SettingsFormsExampleForm() {
  const t = useTranslations('sections.previews.forms');

  return (
    <div className="space-y-4">
      <p className="text-lg font-semibold">{t('title')}</p>
      <SettingsFormsExampleField label={t('name')}>{EXAMPLE_SENDER.name}</SettingsFormsExampleField>
      <SettingsFormsExampleField label={t('email')}>
        <span dir="ltr">{EXAMPLE_SENDER.email}</span>
      </SettingsFormsExampleField>
      <SettingsFormsExampleField label={t('subject')}>
        {t('subjectValue')}
      </SettingsFormsExampleField>
      <SettingsFormsExampleField label={t('details')} className="min-h-16 items-start py-2">
        {t('detailsValue')}
      </SettingsFormsExampleField>
      <span className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">
        {t('send')}
      </span>
    </div>
  );
}
