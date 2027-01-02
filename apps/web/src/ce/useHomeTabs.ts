'use client';

import type { HomeTab, HomeTabs } from '@/utils/homeTabs';

// A self-hosted instance shows the core's main tabs on the home page. The hosted build can
// replace them or add tabs of its own.
export default function useHomeTabs(core: HomeTab[], _projectIds: number[] | null): HomeTabs {
  return { tabs: core, pending: false };
}
