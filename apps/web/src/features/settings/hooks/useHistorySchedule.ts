import { useState } from 'react';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';

// The schedule whose runs are open, as the list last read it, so the sheet follows its status
// and counts. One the list no longer holds stays as it was opened.
export function useHistorySchedule(items: AgentSchedule[] | undefined) {
  const [opened, setOpened] = useState<AgentSchedule | null>(null);
  const schedule = items?.find((item) => item.id === opened?.id) ?? opened;
  return [schedule, setOpened] as const;
}
