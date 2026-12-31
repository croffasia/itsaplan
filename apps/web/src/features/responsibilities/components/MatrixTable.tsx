import Link from 'next/link';
import { CornerDownRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { roles, type Responsibility } from '@/lib/api/endpoints/responsibilities';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { issuePath } from '@/utils/paths';
import { cn } from '@/lib/utils';
import { roleValue, type MatrixRow } from '../utils/matrix';

export default function MatrixTable({
  rows,
  edit,
}: {
  rows: MatrixRow[];
  edit: (row: MatrixRow, role: Responsibility) => void;
}) {
  const ws = useWorkspaceSlug();
  const t = useTranslations('responsibilities');
  const labels = { unavailable: t('unavailable'), unmapped: t('unmapped'), missing: t('missing') };
  const headings = [
    t('issue'),
    t('status'),
    t('responsible'),
    t('outcome'),
    t('consulted'),
    t('informed'),
  ];
  return (
    <div className="mb-4 overflow-x-auto rounded-lg border">
      <table className="w-full text-start text-sm" aria-label={t('title')}>
        <thead className="bg-muted/60 text-muted-foreground">
          <tr>
            {headings.map((title, i) => (
              <th
                key={i}
                scope="col"
                className="px-3 py-2 text-start font-medium whitespace-nowrap"
              >
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => {
            const { project, issue } = row;
            return (
              <tr key={issue.id} className="hover:bg-muted/30">
                <th scope="row" className="max-w-96 min-w-60 px-3 py-3 text-start font-normal">
                  <div className="mb-1 text-xs text-muted-foreground">
                    <bdi>{project.name}</bdi> · <bdi>{project.ref}</bdi> ·{' '}
                    {project.config.framework}
                  </div>
                  <Link
                    className="font-medium hover:underline"
                    href={issuePath(ws, project.ref, issue.sequenceNumber)}
                  >
                    {issue.parentId !== null && (
                      <CornerDownRight className="me-1 inline size-3 rtl:-scale-x-100" />
                    )}
                    <bdi className="me-2 text-muted-foreground">{issue.identifier}</bdi>
                    <bdi className="break-words">{issue.title}</bdi>
                  </Link>
                  {issue.initiative && (
                    <div className="mt-1 text-xs text-muted-foreground" dir="auto">
                      {issue.initiative.title}
                    </div>
                  )}
                </th>
                <td className="px-3 py-2">
                  <bdi>{issue.status}</bdi>
                </td>
                {roles.map((role) => {
                  const text = roleValue(row, role, labels);
                  const mapped = project.config[role] !== null;
                  const unavailable = issue.unavailable.includes(role);
                  const gap =
                    unavailable ||
                    (!issue[role].length && (role === 'owner' || role === 'responsible'));
                  const title = t(
                    role === 'owner' && project.config.framework === 'RACI' ? 'accountable' : role,
                  );
                  return (
                    <td
                      key={role}
                      className={cn(
                        'max-w-56 min-w-32 px-3 py-2 break-words',
                        !issue[role].length && 'text-muted-foreground',
                        gap && 'text-amber-700 dark:text-amber-400',
                      )}
                    >
                      {project.canEdit && mapped && !unavailable ? (
                        <button
                          className="-mx-1 rounded px-1 py-1 text-start hover:bg-accent hover:underline"
                          aria-label={issue.identifier + ' · ' + title + ' · ' + text}
                          onClick={() => edit(row, role)}
                        >
                          <bdi>{text}</bdi>
                        </button>
                      ) : (
                        <bdi>{text}</bdi>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
