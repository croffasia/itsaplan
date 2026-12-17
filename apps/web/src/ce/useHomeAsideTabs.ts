'use client';

import type { HomeAsideTab } from '@/utils/homeAsideTabs';

// A self-hosted instance shows the core's tabs beside the home page's lists: the inbox. The
// hosted build can return them with tabs of its own.
export default function useHomeAsideTabs(
  core: HomeAsideTab[],
  _projectIds: number[] | null,
): HomeAsideTab[] {
  return core;
}
