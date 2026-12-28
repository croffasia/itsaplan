import { expect, it, spyOn } from 'bun:test';
import { RunBudget } from '../../run-budget';

it('shares the wait allowance across calls and counts each wait once', async () => {
  const clock = spyOn(performance, 'now').mockReturnValue(0);
  const budget = new RunBudget(5000, 10000, Infinity, async () => true);
  try {
    await budget.enable();
    const first = budget.beginWait();
    clock.mockReturnValue(7000);
    first();
    clock.mockReturnValue(8000);
    first();
    const next = budget.beginWait();
    expect(budget.signal.aborted).toBe(false);
    clock.mockReturnValue(11001);
    next();
    expect(budget.signal.reason.message).toContain('Timed out waiting for model');
  } finally {
    budget.stop();
    clock.mockRestore();
  }
});

it('resumes the remaining execution time and refuses another call once it is gone', async () => {
  const clock = spyOn(performance, 'now').mockReturnValue(0);
  const budget = new RunBudget(5000, 10000, Infinity, async () => true);
  try {
    await budget.enable();
    clock.mockReturnValue(4000);
    const response = budget.beginWait();
    clock.mockReturnValue(11000);
    response();
    expect(budget.signal.aborted).toBe(false);
    clock.mockReturnValue(12001);
    expect(() => budget.beginWait()).toThrow('Timed out after 5s');
  } finally {
    budget.stop();
    clock.mockRestore();
  }
});
