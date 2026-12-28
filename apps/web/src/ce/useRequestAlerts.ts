'use client';

import type { RequestAlerts } from '@/utils/requestAlerts';

const NONE: RequestAlerts = { items: undefined, hasMore: false, readAt: 0 };

// The requests of an edition that wait for the person, read while `on`, a hidden tab included: each
// new one is shown as a desktop notification beside those of agents. A self-hosted instance has
// only those of agents.
export default function useRequestAlerts(_on: boolean): RequestAlerts {
  return NONE;
}
