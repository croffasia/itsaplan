import { describe, expect, it } from 'bun:test';
import { localeFromAcceptLanguage } from '../locale';

describe('localeFromAcceptLanguage', () => {
  it('uses the preferred supported language', () => {
    expect(localeFromAcceptLanguage('ru;q=0.4,zh-CN;q=0.9,en;q=0.8')).toBe('zh-CN');
  });

  it('matches a supported base language to a regional browser locale', () => {
    expect(localeFromAcceptLanguage('uk-UA,uk;q=0.9,en;q=0.8')).toBe('uk');
  });

  it('matches a regional Arabic browser locale to the supported base language', () => {
    expect(localeFromAcceptLanguage('ar-SA,ar;q=0.9,en;q=0.8')).toBe('ar');
  });

  it('matches a regional Indonesian browser locale to the supported base language', () => {
    expect(localeFromAcceptLanguage('id-ID,id;q=0.9,en;q=0.8')).toBe('id');
  });

  it('matches a Spanish browser header to the supported locale', () => {
    expect(localeFromAcceptLanguage('es-ES,es;q=0.9,en;q=0.8')).toBe('es-ES');
  });

  it('matches a regional Korean browser locale to the supported base language', () => {
    expect(localeFromAcceptLanguage('ko-KR,ko;q=0.9,en;q=0.8')).toBe('ko');
  });

  it('matches a German browser locale to the supported language', () => {
    expect(localeFromAcceptLanguage('de-DE,de;q=0.9,en;q=0.8')).toBe('de');
  });

  it('matches Austrian and Swiss German browser locales', () => {
    expect(localeFromAcceptLanguage('de-AT,de;q=0.9,en;q=0.8')).toBe('de');
    expect(localeFromAcceptLanguage('de-CH,de;q=0.9,en;q=0.8')).toBe('de');
  });

  it('matches a regional Persian browser locale to the supported base language', () => {
    expect(localeFromAcceptLanguage('fa-IR,fa;q=0.9,en;q=0.8')).toBe('fa');
  });

  it('tells Traditional Chinese (Taiwan) apart from Simplified Chinese', () => {
    expect(localeFromAcceptLanguage('zh-TW,zh;q=0.9,en;q=0.8')).toBe('zh-TW');
    expect(localeFromAcceptLanguage('zh,en;q=0.8')).toBe('zh-CN');
  });

  it('gives Traditional Chinese to Hong Kong, Macau and a Traditional script tag', () => {
    expect(localeFromAcceptLanguage('zh-HK,zh;q=0.9,en;q=0.8')).toBe('zh-TW');
    expect(localeFromAcceptLanguage('zh-MO,zh;q=0.9')).toBe('zh-TW');
    expect(localeFromAcceptLanguage('zh-Hant,zh;q=0.9')).toBe('zh-TW');
    expect(localeFromAcceptLanguage('zh-Hant-HK')).toBe('zh-TW');
  });

  it('gives Simplified Chinese to a Simplified script tag and other regions', () => {
    expect(localeFromAcceptLanguage('zh-Hans-HK')).toBe('zh-CN');
    expect(localeFromAcceptLanguage('zh-SG,zh;q=0.9')).toBe('zh-CN');
  });

  it('uses the fallback for a preferred wildcard', () => {
    expect(localeFromAcceptLanguage('ja-JP,*;q=0.9,zh;q=0.8')).toBe('en');
  });

  it('falls back to English when no requested language is supported', () => {
    expect(localeFromAcceptLanguage('ja-JP,nl-NL;q=0.9')).toBe('en');
  });
});
