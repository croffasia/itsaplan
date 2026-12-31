import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { localeFromAcceptLanguage } from './accept-language';

describe('localeFromAcceptLanguage', () => {
  it('uses the preferred supported language', () => {
    assert.equal(localeFromAcceptLanguage('ru;q=0.4,zh-CN;q=0.9,en;q=0.8'), 'zh-CN');
  });

  it('matches a supported base language to a regional browser locale', () => {
    assert.equal(localeFromAcceptLanguage('uk-UA,uk;q=0.9,en;q=0.8'), 'uk');
  });

  it('matches a regional Arabic browser locale to the supported base language', () => {
    assert.equal(localeFromAcceptLanguage('ar-SA,ar;q=0.9,en;q=0.8'), 'ar');
  });

  it('matches a regional Indonesian browser locale to the supported base language', () => {
    assert.equal(localeFromAcceptLanguage('id-ID,id;q=0.9,en;q=0.8'), 'id');
  });

  it('matches a Spanish browser header to the supported locale', () => {
    assert.equal(localeFromAcceptLanguage('es-ES,es;q=0.9,en;q=0.8'), 'es-ES');
  });

  it('matches a regional Korean browser locale to the supported base language', () => {
    assert.equal(localeFromAcceptLanguage('ko-KR,ko;q=0.9,en;q=0.8'), 'ko');
  });

  it('matches a German browser locale to the supported language', () => {
    assert.equal(localeFromAcceptLanguage('de-DE,de;q=0.9,en;q=0.8'), 'de');
  });

  it('matches Austrian and Swiss German browser locales', () => {
    assert.equal(localeFromAcceptLanguage('de-AT,de;q=0.9,en;q=0.8'), 'de');
    assert.equal(localeFromAcceptLanguage('de-CH,de;q=0.9,en;q=0.8'), 'de');
  });

  it('matches a regional Persian browser locale to the supported base language', () => {
    assert.equal(localeFromAcceptLanguage('fa-IR,fa;q=0.9,en;q=0.8'), 'fa');
  });

  it('tells Traditional Chinese (Taiwan) apart from Simplified Chinese', () => {
    assert.equal(localeFromAcceptLanguage('zh-TW,zh;q=0.9,en;q=0.8'), 'zh-TW');
    assert.equal(localeFromAcceptLanguage('zh,en;q=0.8'), 'zh-CN');
  });

  it('gives Traditional Chinese to Hong Kong, Macau and a Traditional script tag', () => {
    assert.equal(localeFromAcceptLanguage('zh-HK,zh;q=0.9,en;q=0.8'), 'zh-TW');
    assert.equal(localeFromAcceptLanguage('zh-MO,zh;q=0.9'), 'zh-TW');
    assert.equal(localeFromAcceptLanguage('zh-Hant,zh;q=0.9'), 'zh-TW');
    assert.equal(localeFromAcceptLanguage('zh-Hant-HK'), 'zh-TW');
  });

  it('gives Simplified Chinese to a Simplified script tag and other regions', () => {
    assert.equal(localeFromAcceptLanguage('zh-Hans-HK'), 'zh-CN');
    assert.equal(localeFromAcceptLanguage('zh-SG,zh;q=0.9'), 'zh-CN');
  });

  it('uses the fallback for a preferred wildcard', () => {
    assert.equal(localeFromAcceptLanguage('ja-JP,*;q=0.9,zh;q=0.8'), 'en');
  });

  it('falls back to English when no requested language is supported', () => {
    assert.equal(localeFromAcceptLanguage('ja-JP,nl-NL;q=0.9'), 'en');
  });
});
