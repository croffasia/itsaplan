'use client';

import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { ActionExtensionEntry } from '@/utils/actions';

// A self-hosted instance adds nothing to actions. An edition returns the extensions its api
// keeps a block of on an action (setActionExtensions).
export default function useActionExtensions(_project: ProjectDetail): ActionExtensionEntry[] {
  return [];
}
