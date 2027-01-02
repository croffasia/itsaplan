import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ManagementPerson } from '@/lib/api/endpoints/analytics';
import { hours, managementTotals, percent } from './management';
import { managementCsv } from './managementCsv';

const project = {
  ref: 'ops.PLAN',
  pointsEstimateEnabled: true,
  timeEstimateEnabled: true,
  timeLoggingEnabled: true,
};
const person: ManagementPerson = {
  userId: 'sam',
  name: 'Sam',
  assigned: 5,
  completed: 3,
  overdue: 1,
  blocked: 2,
  withDueDate: 2,
  onTime: 1,
  estimateMinutes: 120,
  completedMinutes: 90,
  points: 10,
  completedPoints: 4,
  loggedMinutes: 31,
};
const unassigned = { ...person, userId: null, name: null, completed: 2, loggedMinutes: 0 };
const logger = { ...managementTotals([]), userId: 'mia', name: 'Mia', loggedMinutes: 93 };
const totals = managementTotals([person, unassigned, logger]);

describe('management totals', () => {
  it('counts unassigned issues and people who only logged time', () => {
    assert.deepEqual(totals, {
      assigned: 10,
      completed: 5,
      overdue: 2,
      blocked: 4,
      withDueDate: 4,
      onTime: 2,
      estimateMinutes: 240,
      completedMinutes: 180,
      points: 20,
      completedPoints: 8,
      loggedMinutes: 124,
    });
  });

  it('rounds after adding minutes and distinguishes zero from a missing denominator', () => {
    assert.equal(hours(totals.loggedMinutes), 2.07);
    assert.equal(percent(2, 3), 66.67);
    assert.equal(percent(0, 3), 0);
    assert.equal(percent(0, 0), null);
  });
});

describe('managementCsv', () => {
  it('exports the visible person with the report denominators and filter dates', () => {
    const csv = managementCsv([person], totals, project, {
      from: '2026-01-01',
      to: '2026-01-31',
      initiativeId: 42,
    });
    assert.ok(csv.startsWith('\ufeffproject,from,to,initiative_id,user_id,name,'));
    assert.deepEqual(csv.split('\r\n').slice(1), [
      '"ops.PLAN","2026-01-01","2026-01-31",42,"sam","Sam",5,3,1,2,60,2,1,50,60,10,4,40,120,90,2,1.5,75,31,0.52,25',
      '',
    ]);
  });

  it('leaves undefined rates blank and omits disabled estimates independently of logging', () => {
    const [header, row] = managementCsv(
      [logger],
      totals,
      {
        ...project,
        pointsEstimateEnabled: false,
        timeEstimateEnabled: false,
      },
      {},
    ).split('\r\n');
    assert.doesNotMatch(header!, /points|estimate/);
    assert.equal(row, '"ops.PLAN",,,,"mia","Mia",0,0,0,0,,0,0,,0,93,1.55,75');
    const csv = managementCsv([person], totals, { ...project, timeLoggingEnabled: false }, {});
    assert.doesNotMatch(csv, /logged/);
    assert.match(csv, /estimated_hours/);
  });

  it('quotes commas, quotes, newlines and Unicode inside a name', () => {
    const csv = managementCsv([{ ...person, name: '李, "Sam"\r\nQA' }], totals, project, {});
    assert.ok(csv.includes('"李, ""Sam""\r\nQA"'));
  });

  it('keeps formula-like text literal even after whitespace or invisible characters', () => {
    for (const name of ['=1+2', ' +2', '\t-3', '\u200b@a', '＝4', '\r\n+5']) {
      const csv = managementCsv([{ ...person, name }], totals, project, {});
      assert.ok(csv.includes('"\'' + name + '"'));
    }
  });
});
