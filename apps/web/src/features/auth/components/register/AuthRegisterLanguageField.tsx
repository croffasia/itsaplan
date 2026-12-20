'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { setLocaleCookie } from '@/i18n/cookie';
import { LOCALES, LOCALE_LABELS, type Locale } from '@/i18n/locales';

// The language of the first account. The screen changes to it at once.
export default function AuthRegisterLanguageField({
  value,
  pending,
  onChange,
}: {
  value: Locale;
  pending: boolean;
  onChange: (value: Locale) => void;
}) {
  const t = useTranslations('common');
  const router = useRouter();

  function choose(locale: Locale) {
    onChange(locale);
    setLocaleCookie(locale);
    router.refresh();
  }

  return (
    <Field>
      <FieldLabel htmlFor="language">{t('language')}</FieldLabel>
      <Select value={value} onValueChange={choose} disabled={pending}>
        <SelectTrigger id="language" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LOCALES.map((locale) => (
            <SelectItem key={locale} value={locale}>
              {LOCALE_LABELS[locale]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
