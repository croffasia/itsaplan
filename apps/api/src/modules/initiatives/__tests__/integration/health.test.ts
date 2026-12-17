import { describe, it, expect } from 'bun:test';
import { db } from '@repo/db';
import { sql } from 'drizzle-orm';
import { healthSql } from '../../health';

// Health compares progress (the share of completed issues) with elapsed time (the share
// of the start->target window that has passed), read against the database clock.

function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

interface Case {
  total: number;
  completed: number;
  canceled?: number;
  startDate?: string | null;
  targetDate?: string | null;
  createdAt?: string;
}

async function health(c: Case): Promise<string | null> {
  const value = healthSql({
    total: sql`${c.total}::int`,
    completed: sql`${c.completed}::int`,
    canceled: sql`${c.canceled ?? 0}::int`,
    startDate: sql`${c.startDate === undefined ? day(-15) : c.startDate}::date`,
    targetDate: sql`${c.targetDate === undefined ? day(15) : c.targetDate}::date`,
    createdAt: sql`${c.createdAt ?? `${day(-15)}T00:00:00Z`}::timestamptz`,
  });
  const [row] = await db.execute<{ health: string | null }>(sql`select ${value} as health`);
  return row!.health;
}

describe('healthSql', () => {
  it('is null when there is no open work', async () => {
    expect(await health({ total: 0, completed: 0 })).toBeNull();
    expect(await health({ total: 3, completed: 0, canceled: 3 })).toBeNull();
  });

  it('is on_track when everything is completed', async () => {
    expect(await health({ total: 5, completed: 5, targetDate: day(-5) })).toBe('on_track');
  });

  it('is null when there is no target date', async () => {
    expect(await health({ total: 4, completed: 1, targetDate: null })).toBeNull();
  });

  it('is on_track when progress keeps up with elapsed time', async () => {
    expect(await health({ total: 4, completed: 2 })).toBe('on_track');
  });

  it('is at_risk when moderately behind schedule', async () => {
    expect(await health({ total: 3, completed: 1 })).toBe('at_risk');
  });

  it('is off_track when far behind schedule', async () => {
    expect(await health({ total: 4, completed: 0, startDate: day(-27), targetDate: day(3) })).toBe(
      'off_track',
    );
  });

  it('is off_track when the target date has passed and work remains', async () => {
    expect(await health({ total: 4, completed: 3, startDate: day(-35), targetDate: day(-5) })).toBe(
      'off_track',
    );
  });

  it('starts the window at creation when there is no start date', async () => {
    expect(await health({ total: 4, completed: 2, startDate: null })).toBe('on_track');
    expect(
      await health({
        total: 4,
        completed: 2,
        startDate: null,
        createdAt: `${day(-27)}T00:00:00Z`,
        targetDate: day(3),
      }),
    ).toBe('off_track');
  });
});
