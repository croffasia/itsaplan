'use client';

import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import PublicSharesEmpty from './components/PublicSharesEmpty';
import PublicSharesRevokeAll from './components/PublicSharesRevokeAll';
import PublicSharesTable from './components/PublicSharesTable';
import { useProjectSharesQuery } from './services/shares.service';
import { shareRows } from './utils/shareRows';

// The project's public links (/:team/:projectKey/public): every issue, saved view and
// document that has an unexpired share link, with its expiry. Each can be revoked here, and
// the header action revokes all of them at once.
export default function PublicSharesPage() {
  const t = useTranslations('common.share');
  const tCommon = useTranslations('common');
  const tNav = useTranslations('nav');
  const { project } = useShell();
  const ws = useWorkspaceSlug();
  const projectRef = project?.project.ref ?? '';
  const { data: shares, isError } = useProjectSharesQuery(projectRef);
  if (!project) return null;

  const { sharingEnabled } = project;
  const rows = shares ? shareRows(shares, ws, project) : [];

  function renderBody() {
    if (isError && !shares) {
      return <p className="text-sm text-muted-foreground">{tCommon('genericError')}</p>;
    }
    if (!shares) return <ListSkeleton rowClassName="h-12" />;
    if (rows.length === 0) return <PublicSharesEmpty sharingEnabled={sharingEnabled} />;
    return (
      <div className="flex flex-col gap-4">
        {!sharingEnabled && (
          <Alert className="bg-amber-500/10 text-amber-700 dark:text-amber-300">
            <Info />
            <AlertDescription className="text-current">{t('overviewClosed')}</AlertDescription>
          </Alert>
        )}
        <PublicSharesTable projectKey={projectRef} rows={rows} />
      </div>
    );
  }

  return (
    <SectionPageView
      title={tNav('public')}
      description={t('overviewDescription')}
      docs="public-links"
      wide
      actions={
        rows.filter((row) => row.canRevoke).length > 1 && (
          <PublicSharesRevokeAll projectKey={projectRef} />
        )
      }
    >
      {renderBody()}
    </SectionPageView>
  );
}
