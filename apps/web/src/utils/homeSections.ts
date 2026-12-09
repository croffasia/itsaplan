import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

// A place that belongs to no project, listed under Home in the sidebar and opened at
// /home/<slug>, with its `badge` (a count, hidden at 0). The core's have routes of their own;
// one the hosted build adds (useHomeSections in `@/cloud`) carries its page in `Component`.
// The places an edition lists, and whether it is still loading what decides them: a link
// straight to one of its places waits while `pending` rather than call the place unknown.
export interface HomeSections {
  sections: HomeSection[];
  pending: boolean;
}

export interface HomeSection {
  slug: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  Component?: ComponentType;
}
