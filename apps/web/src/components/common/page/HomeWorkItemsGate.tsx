'use client';

import type { ReactNode } from 'react';
import { useHomeReadsWorkItems } from '@/hooks/useHomeReadsWorkItems';
import WorkItemsNoAccess from './WorkItemsNoAccess';

// The layout of the places under Home that only show work items.
export default function HomeWorkItemsGate({ children }: { children: ReactNode }) {
  return useHomeReadsWorkItems() ? children : <WorkItemsNoAccess />;
}
