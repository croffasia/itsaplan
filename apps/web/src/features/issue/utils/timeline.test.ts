import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { setDisplayLocale } from '@/utils/dates';
import { durationLabel } from './timeline';

describe('durationLabel', () => {
  afterEach(() => setDisplayLocale(DEFAULT_LOCALE));

  it('writes under a minute in the display language', () => {
    assert.equal(durationLabel(30_000), '<1m');
    setDisplayLocale('zh-CN');
    assert.ok(durationLabel(30_000).includes('分钟'), durationLabel(30_000));
  });
});
