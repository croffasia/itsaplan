'use client';

import type { CycleReportSection } from '@/utils/cycleReportSections';

// A self-hosted instance shows the core's sections of a cycle's Progress tab. The hosted
// build can return them with sections of its own.
export default function useCycleReportSections(core: CycleReportSection[]): CycleReportSection[] {
  return core;
}
