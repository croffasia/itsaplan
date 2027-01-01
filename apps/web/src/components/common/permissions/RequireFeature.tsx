'use client';

import { useContext, type ReactNode } from 'react';
import Link from 'next/link';
import { ShellCtx } from '@/context/shellContext';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { ProjectFeatures } from '@/lib/api/endpoints/settings';
import { settingsPath } from '@/utils/paths';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useFeatureLabel } from '@/hooks/useFeatureLabel';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/page/EmptyState';
import { useTranslations } from 'next-intl';

// Gates a section that an owner can turn off for the project (Settings ->
// General). With the feature on it renders the section; with it off it explains
// where to turn it back on, and offers the link to an owner. A section the
// workspace's limits block cannot be turned on there, so it only says the section is
// not available. Reaching a disabled section takes a typed URL — its navigation
// entries are hidden.
export default function RequireFeature({
  feature,
  children,
}: {
  feature: keyof ProjectFeatures;
  children: ReactNode;
}) {
  const t = useTranslations('common');
  const featureLabel = useFeatureLabel();
  const features = useProjectFeatures();
  const { isOwner } = usePermissions();
  const { projectKey } = useShellRoute();
  const ws = useWorkspaceSlug();
  const project = useContext(ShellCtx)?.project?.project;

  if (features[feature]) return <>{children}</>;
  const blocked = !!project && !project.availableFeatures.includes(feature);

  return (
    <EmptyState
      title={t('featureOffTitle', { feature: featureLabel(feature) })}
      description={t(blocked ? 'featureUnavailableHint' : 'featureOffHint')}
    >
      {!blocked && isOwner && projectKey && (
        <Button size="sm" asChild>
          <Link href={settingsPath(ws, projectKey, 'general')}>{t('openGeneralSettings')}</Link>
        </Button>
      )}
    </EmptyState>
  );
}
