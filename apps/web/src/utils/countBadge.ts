// A count as a badge shows it: past 99 it reads "99+", so the badge keeps its size.
export const countBadge = (count: number) => (count > 99 ? '99+' : String(count));
