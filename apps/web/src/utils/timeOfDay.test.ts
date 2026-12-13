import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { LOCALES } from '@/i18n/locales';
import { setDisplayLocale } from './dates';
import { formatTimeOfDay, parseTimeOfDay } from './timeOfDay';

// Both halves of the day, noon and the minutes around midnight.
const TIMES = ['00:05', '06:15', '09:30', '12:00', '12:45', '14:30', '19:10', '23:59'];

afterEach(() => setDisplayLocale('en'));

describe('formatTimeOfDay', () => {
  it('writes the time on the clock asked for', () => {
    assert.equal(formatTimeOfDay('14:05', '24h'), '14:05');
    assert.equal(formatTimeOfDay('09:05', '24h'), '09:05');
    assert.equal(formatTimeOfDay('00:30', '24h'), '00:30');
    assert.equal(formatTimeOfDay('14:05', '12h'), '2:05 PM');
    assert.equal(formatTimeOfDay('00:30', '12h'), '12:30 AM');
  });
});

describe('parseTimeOfDay', () => {
  it('reads a time on either clock', () => {
    assert.equal(parseTimeOfDay('14:30'), '14:30');
    assert.equal(parseTimeOfDay('2:30 pm'), '14:30');
    assert.equal(parseTimeOfDay('2:30 p. m.'), '14:30');
    assert.equal(parseTimeOfDay('2:30p'), '14:30');
    assert.equal(parseTimeOfDay('12:15 AM'), '00:15');
    assert.equal(parseTimeOfDay('12 pm'), '12:00');
    assert.equal(parseTimeOfDay('9:05 am'), '09:05');
  });

  it('reads the short and separated forms', () => {
    assert.equal(parseTimeOfDay('1430'), '14:30');
    assert.equal(parseTimeOfDay('930'), '09:30');
    assert.equal(parseTimeOfDay('9'), '09:00');
    assert.equal(parseTimeOfDay('9h00'), '09:00');
    assert.equal(parseTimeOfDay('09.00'), '09:00');
    assert.equal(parseTimeOfDay(' 7:5 '), '07:05');
  });

  it('is null for what is no time', () => {
    assert.equal(parseTimeOfDay(''), null);
    assert.equal(parseTimeOfDay('noon'), null);
    assert.equal(parseTimeOfDay('25:00'), null);
    assert.equal(parseTimeOfDay('9:60'), null);
    assert.equal(parseTimeOfDay('9:000'), null);
    assert.equal(parseTimeOfDay('12345'), null);
    assert.equal(parseTimeOfDay('1:2:3'), null);
  });

  it('reads back every time it writes, in every language and on both clocks', () => {
    for (const locale of LOCALES) {
      setDisplayLocale(locale);
      for (const format of ['12h', '24h'] as const) {
        for (const time of TIMES) {
          const written = formatTimeOfDay(time, format);
          assert.equal(parseTimeOfDay(written), time, `${locale} ${format} "${written}"`);
        }
      }
    }
  });
});
