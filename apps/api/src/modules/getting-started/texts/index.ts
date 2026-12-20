import type { Locale } from '@repo/mailer';
import { ar } from './ar';
import { de } from './de';
import { en } from './en';
import { esES } from './es-ES';
import { fa } from './fa';
import { fr } from './fr';
import { id } from './id';
import { it } from './it';
import { ko } from './ko';
import { ptBR } from './pt-BR';
import { ru } from './ru';
import { tr } from './tr';
import type { GuideTexts } from './types';
import { uk } from './uk';
import { zhCN } from './zh-CN';
import { zhTW } from './zh-TW';

export const GUIDE_TEXTS: Record<Locale, GuideTexts> = {
  en,
  uk,
  ru,
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  ar,
  fa,
  fr,
  'pt-BR': ptBR,
  id,
  it,
  'es-ES': esES,
  ko,
  de,
  tr,
};
