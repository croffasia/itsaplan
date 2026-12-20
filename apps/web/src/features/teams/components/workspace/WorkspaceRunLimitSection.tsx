'use client';

import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Workspace } from '@/lib/api/endpoints/workspaces';
import { useUpdateWorkspace } from '@/services/workspaces.service';
import SettingsSection from '@/components/common/page/SettingsSection';
import AutosaveInput from '@/components/common/fields/AutosaveInput';

// The highest run limit the api takes where the instance sets no ceiling.
const MAX_RUN_LIMIT = 1000;

export default function WorkspaceRunLimitSection({ workspace }: { workspace: Workspace }) {
  const t = useTranslations('teams.workspace');
  const update = useUpdateWorkspace(workspace.id);
  const isOwner = workspace.role === 'owner';
  const cap = workspace.maxConcurrentRunsCap;
  const max = cap > 0 ? cap : MAX_RUN_LIMIT;
  let hint = t('runLimit.description');
  if (!isOwner) hint = t('runLimit.ownerOnly');
  else if (cap > 0) hint = t('runLimit.descriptionCapped', { max: cap });

  return (
    <SettingsSection
      title={t('runLimit.title')}
      description={hint}
      action={
        isOwner ? (
          <AutosaveInput
            type="number"
            min={0}
            max={max}
            step={1}
            inputMode="numeric"
            className="h-8 w-24"
            aria-label={t('runLimit.title')}
            value={String(workspace.maxConcurrentRuns)}
            valid={(draft) => /^\d+$/.test(draft.trim()) && Number(draft) <= max}
            onSave={async (value) => {
              await update.mutateAsync({ maxConcurrentRuns: Number(value) });
              toast.success(t('info.saved'));
            }}
          />
        ) : (
          <span className="text-sm">
            {workspace.maxConcurrentRuns > 0 ? workspace.maxConcurrentRuns : t('runLimit.none')}
          </span>
        )
      }
    />
  );
}
