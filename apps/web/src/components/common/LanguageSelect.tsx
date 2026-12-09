'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Languages } from 'lucide-react';
import { LOCALES, LOCALE_LABELS, isLocale } from '@/i18n/locales';
import { setLocaleCookie } from '@/i18n/cookie';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// The interface language of the screens a person meets before signing in: sign-in,
// sign-up, an invite. It writes the cookie the server renders from and renders again;
// once signed in, the account preference takes over.
export default function LanguageSelect() {
  const t = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();

  const change = (next: string) => {
    if (!isLocale(next) || next === locale) return;
    setLocaleCookie(next);
    router.refresh();
  };

  return (
    <Select value={locale} onValueChange={change}>
      <SelectTrigger
        size="sm"
        aria-label={t('language')}
        className="mx-auto w-auto gap-1.5 border-0 bg-transparent text-xs text-muted-foreground shadow-none dark:bg-transparent"
      >
        <Languages className="size-3.5" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="center">
        {LOCALES.map((value) => (
          <SelectItem key={value} value={value}>
            {LOCALE_LABELS[value]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
