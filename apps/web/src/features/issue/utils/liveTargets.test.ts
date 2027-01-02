import assert from 'node:assert/strict';
import { it } from 'node:test';
import { qk } from '@/services/queryKeys';
import { issueLiveTargets } from './liveTargets';

it('refreshes the time log with the rest of the issue screen', () => {
  assert.deepEqual(
    issueLiveTargets('MKT', 7).find((key) => key[0] === qk.worklogs(7)[0]),
    qk.worklogs(7),
  );
});
