import type { Burnup } from '@/lib/api/endpoints/analytics';
import type { CycleBurnupPoint } from '@/utils/cyclePace';
import { buildBurnupPoints } from '@/utils/burnupSeries';

// The initiative's burnup as the report chart draws it: scope and done up to today, then
// the projection of done at the current pace, its likely range, and the scope ahead. The
// scope ahead grows as the forecast expects and then holds, up to the end of the axis.
export function initiativeBurnupPoints(burnup: Burnup): CycleBurnupPoint[] {
  const today = burnup.days.at(-1)?.date;
  return buildBurnupPoints(burnup, true).map((p) => {
    const point: CycleBurnupPoint = { date: p.date };
    if (p.scope != null) point.scope = p.scope;
    if (p.completed != null) point.completed = p.completed;
    if (p.projection != null) point.projection = p.projection;
    if (p.band) point.band = p.band;
    if (today && p.date >= today) {
      point.scopeAhead =
        p.date === today ? p.scope : (p.scopeProjection ?? burnup.forecast.projectedScope);
    }
    return point;
  });
}
