import { useState } from 'react';
import { CheckCircle2, Circle, CircleX, Minus, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReleaseDetail } from '@/lib/api/endpoints/releases';
import { formatDateTime } from '@/utils/dates';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { issuePath, parseIssueIdentifier } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import IssueLink from '@/components/common/IssueLink';
import SettingsSection from '@/components/common/page/SettingsSection';
import type { ReleaseEditor } from './ReleaseOverview';
import ReleaseProgress from './ReleaseProgress';
import ReleaseScopeDialog from './ReleaseScopeDialog';

export default function ReleaseScope({
  teamId,
  release,
  editor,
}: {
  teamId: number;
  release: ReleaseDetail;
  editor?: ReleaseEditor;
}) {
  const t = useTranslations('releases');
  const init = useTranslations('initiatives');
  const ws = useWorkspaceSlug();
  const [change, setChange] = useState<'add' | number>();
  const removing = release.issues.find((issue) => issue.id === change);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {release.issues.length > 0 && <ReleaseProgress issues={release.issues} />}
      <SettingsSection
        title={init('detailTabs.issues')}
        action={
          editor && (
            <Button
              variant="outline"
              size="sm"
              disabled={editor.pending}
              onClick={() => setChange('add')}
            >
              <Plus />
              {init('issuesEmpty.add')}
            </Button>
          )
        }
      >
        {!release.issues.length && <p className="text-sm text-muted-foreground">{t('noIssues')}</p>}
        <ul className="divide-y divide-divider">
          {release.issues.map((issue) => {
            let Icon = Circle;
            if (issue.done) Icon = CheckCircle2;
            if (issue.canceled) Icon = CircleX;
            const sequence = parseIssueIdentifier(issue.identifier)!.sequenceNumber;
            return (
              <li key={issue.id} className="flex items-center gap-2 py-2">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <IssueLink
                  issueId={issue.id}
                  href={issuePath(ws, issue.projectRef, sequence)}
                  className="min-w-0 flex-1 text-sm hover:underline"
                >
                  <span dir="ltr" className="me-2 font-mono text-xs text-subtle-foreground">
                    {issue.identifier}
                  </span>
                  <bdi className="wrap-anywhere">{issue.title}</bdi>
                  <p dir="auto" className="text-xs wrap-anywhere text-muted-foreground">
                    {[issue.status, issue.projectName, issue.cycleName, ...issue.components]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </IssueLink>
                {editor && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`${t('remove')} ${issue.identifier}`}
                    disabled={editor.pending}
                    onClick={() => setChange(issue.id)}
                  >
                    <Minus />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </SettingsSection>
      {release.changes.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{t('history')}</summary>
          <ol className="mt-2 divide-y divide-divider">
            {release.changes.map((item, index) => (
              <li className="py-2" key={index}>
                {t(item.action === 'add' ? 'added' : 'removed', { issue: item.identifier })}
                <time dateTime={item.createdAt} className="ms-2 text-xs text-muted-foreground">
                  {formatDateTime(item.createdAt)}
                </time>
                {item.reason && (
                  <p dir="auto" className="wrap-anywhere text-muted-foreground">
                    {item.reason}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
      {editor && (change === 'add' || removing) && (
        <ReleaseScopeDialog
          teamId={teamId}
          release={release}
          editor={editor}
          removing={removing}
          onClose={() => setChange(undefined)}
        />
      )}
    </div>
  );
}
