import type { ManagementPerson } from '@/lib/api/endpoints/analytics';

export type ManagementTotals = Omit<ManagementPerson, 'userId' | 'name'>;

export function managementTotals(people: ManagementPerson[]): ManagementTotals {
  const total: ManagementTotals = {
    assigned: 0,
    completed: 0,
    overdue: 0,
    blocked: 0,
    withDueDate: 0,
    onTime: 0,
    estimateMinutes: 0,
    completedMinutes: 0,
    points: 0,
    completedPoints: 0,
    loggedMinutes: 0,
  };
  for (const person of people) {
    total.assigned += person.assigned;
    total.completed += person.completed;
    total.overdue += person.overdue;
    total.blocked += person.blocked;
    total.withDueDate += person.withDueDate;
    total.onTime += person.onTime;
    total.estimateMinutes += person.estimateMinutes;
    total.completedMinutes += person.completedMinutes;
    total.points += person.points;
    total.completedPoints += person.completedPoints;
    total.loggedMinutes += person.loggedMinutes;
  }
  return total;
}

export function percent(part: number, total: number): number | null {
  return total > 0 ? Math.round((part * 10000) / total) / 100 : null;
}

export function hours(minutes: number): number {
  return Math.round((minutes * 100) / 60) / 100;
}
