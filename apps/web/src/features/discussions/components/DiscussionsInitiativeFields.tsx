'use client';

import type { ReactNode } from 'react';
import HealthBadge from '@/components/common/HealthBadge';
import InitiativeFields from '@/components/common/fields/InitiativeFields';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useInitiativeQuery, useUpdateInitiative } from '@/services/initiatives.service';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';

// The pills of an initiative's own page above its discussion, with its health, which is
// computed and only shown. Someone who may not edit the initiative reads their values. `fallback`
// stands in until it loads.
export default function DiscussionsInitiativeFields({
  initiativeId,
  fallback,
}: {
  initiativeId: number;
  fallback: ReactNode;
}) {
  const initiative = useInitiativeQuery(initiativeId).data;
  const update = useUpdateInitiative();
  useLiveRefresh({
    scope: revScope.initiative(initiativeId),
    targets: [qk.initiative(initiativeId)],
  });

  if (!initiative) return fallback;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <InitiativeFields
        initiative={initiative}
        onPatch={(patch) => update.mutate({ id: initiativeId, patch })}
        readOnly={!initiative.editable}
      />
      {initiative.health && <HealthBadge health={initiative.health} />}
    </div>
  );
}
