import { addDays, toDateStr } from '@/utils/dates';

// The sample data the drawing of a locked widget shows. It is fixed, so every render draws
// the same widget, and dated from today, so its axes read as now.

export const mockDay = (offset: number) => toDateStr(addDays(new Date(), offset));

// A number in [0, 1) for each index, the same on every render.
export function mockNoise(i: number): number {
  const v = Math.sin(i * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

// Twelve weeks of a count around `base`.
export const mockWeeks = (base: number, seed: number) =>
  Array.from({ length: 12 }, (_, i) => Math.round(base * (0.4 + mockNoise(seed * 31 + i) * 1.2)));
