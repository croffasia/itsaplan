import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { setDisplayLocale } from '@/utils/dates';
import { formatDays } from './cycleReport';

describe('formatDays', () => {
  afterEach(() => setDisplayLocale(DEFAULT_LOCALE));

  it('rounds to one decimal the way toFixed does', () => {
    assert.equal(formatDays(1.15), '1.1d');
    assert.equal(formatDays(2.34), '2.3d');
    assert.equal(formatDays(3), '3d');
  });

  it('writes the day in the display language', () => {
    setDisplayLocale('zh-CN');
    assert.ok(formatDays(2.34).includes('天'), formatDays(2.34));
  });
});
