'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import Modal from '@/components/common/overlay/Modal';
import { useCyclesQuery, type CycleTarget, type CyclesSource } from '@/services/cycles.service';
import { cycleDefaults } from '@/utils/cycleDefaults';
import CycleForm from '@/components/common/cycle-form/CycleForm';
import { useCycleScope } from '../hooks/useCycleScope';
import { sameOwner } from '../utils/cycleOwner';
import type { CyclePlace } from '../utils/cyclePlaces';
import CycleFormPlace from './home/CycleFormPlace';

// Creating a cycle or editing one. Both need every cycle of its owner, the project or
// the team: a new one is filled in from the last of them, and neither may take dates
// another one holds. The list is its own request — the cycles page loads the planned
// ones and pages the rest — so the dialog opens on a placeholder and mounts the form
// once it is in. Under Home a new cycle goes to one of `home.places`, picked in the title and
// starting at `home.initial`.
export default function CycleFormDialog({
  source,
  cycle,
  home,
  onClose,
}: {
  source: CyclesSource;
  cycle?: Cycle;
  home?: { places: CyclePlace[]; initial: CyclePlace };
  onClose: () => void;
}) {
  const t = useTranslations('cycles');
  const tCommon = useTranslations('common');
  const [place, setPlace] = useState(home?.initial);
  const { data } = useCyclesQuery(
    'projectKey' in source ? source : { workspaceId: source.workspaceId, projectIds: null },
  );
  const named = useCycleScope(source, cycle);
  const scope: ReactNode =
    home && place ? (
      <CycleFormPlace value={place} places={home.places} onChange={setPlace} />
    ) : (
      named
    );

  if (!data) {
    return (
      <Modal
        title={cycle ? t('form.editTitle') : t('form.newTitle')}
        scope={scope}
        onClose={onClose}
      >
        <p className="text-sm text-muted-foreground">{tCommon('loading')}</p>
      </Modal>
    );
  }

  // A list holds cycles of several owners: a project its own and its team's, Home those of
  // every team and project. Only the owner's own number a new cycle or keep dates from it.
  const owns = (c: Cycle) => {
    if (cycle) return sameOwner(c, cycle);
    if (place) return place.kind === 'team' ? c.teamId === place.id : c.projectId === place.id;
    return c.teamId == null;
  };
  let target: CycleTarget | undefined = 'projectKey' in source ? source : undefined;
  if (place) target = place.kind === 'team' ? { teamId: place.id } : { projectKey: place.ref };
  const cycles = data.filter(owns);
  return (
    <CycleForm
      target={target}
      cycle={cycle}
      cycles={cycles}
      defaults={cycleDefaults(cycles, (n) => t('defaultName', { n }))}
      scope={scope}
      onClose={onClose}
    />
  );
}
