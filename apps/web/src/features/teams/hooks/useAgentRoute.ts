'use client';

import { useCallback, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { AiAgent } from '@/lib/api/endpoints/agents';

type AgentTarget = number | 'new';

// The agent sheet follows the URL: `<list>/new` creates one, `<list>/<id>` opens one. A
// created agent takes its own URL through history.replaceState, which Next keeps in sync
// with usePathname without a navigation, so the sheet stays mounted and still shows the
// key it revealed once.
export function useAgentRoute(listPath: string, agentPath: (agent: AgentTarget) => string) {
  const router = useRouter();
  const last = usePathname().split('/').pop() ?? '';
  const target: AgentTarget | null =
    last === 'new' ? 'new' : /^\d+$/.test(last) ? Number(last) : null;
  const [created, setCreated] = useState<number | null>(null);
  // Kept only while the URL still names it: opening another agent drops it.
  const createdId = created != null && target === created ? created : null;

  const open = useCallback(
    (agent: AgentTarget) => router.push(agentPath(agent)),
    [router, agentPath],
  );
  const close = useCallback(() => {
    setCreated(null);
    router.push(listPath);
  }, [router, listPath]);
  const onCreated = useCallback(
    (agent: AiAgent) => {
      setCreated(agent.id);
      window.history.replaceState(window.history.state, '', agentPath(agent.id));
    },
    [agentPath],
  );

  // The agent created in the open sheet, which that sheet keeps editing.
  return { target, createdId, open, close, onCreated };
}
