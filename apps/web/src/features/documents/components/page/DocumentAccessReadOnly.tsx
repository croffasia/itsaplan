'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ProjectDocument, ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentSpace } from '../../context/documentSpace';
import { useDocumentPermissions } from '../../hooks/useDocumentPermissions';
import { useSession } from '@/lib/auth-client';
import Avatar from '@/components/common/Avatar';
import { useDocumentLinks } from '../../context/documentLinks';
import { DOCUMENT_ACCESS_ICON } from '../../utils/documentAccess';
import DocumentsRailIcon from '../DocumentsRailIcon';

// Who can open the page, for someone who may not change it or when it takes its parent's access.
export default function DocumentAccessReadOnly({
  spaceKey,
  document,
  inheritedFrom,
  onClose,
}: {
  spaceKey: string;
  document: ProjectDocument;
  inheritedFrom: ProjectDocumentSummary | null;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();
  const { data: session } = useSession();
  const space = useDocumentSpace();
  const { can } = useDocumentPermissions();
  const me = session?.user.id ?? null;
  const assignees = space?.people ?? [];
  const owner = assignees.find((a) => a.userId === document.ownerUserId);
  const visibility = document.visibility;
  const Icon = DOCUMENT_ACCESS_ICON[visibility];

  let title: string;
  if (visibility === 'public') title = t('access.everyoneIn', { project: space?.name ?? '' });
  else if (visibility === 'restricted') title = t('access.specificPeople');
  else if (owner && owner.userId !== me) title = t('access.onlyPerson', { name: owner.name });
  else title = t('access.onlyYou');
  const people =
    visibility === 'restricted'
      ? [document.ownerUserId, ...document.memberIds]
          .map((userId) => assignees.find((a) => a.userId === userId))
          .filter((person) => person != null)
      : [];
  let note: string | null;
  if (inheritedFrom) note = null;
  else if (document.accessFromParent) note = t('access.fromHiddenParent');
  else if (!can('documents', 'edit')) note = t('access.roleCannotChange');
  else if (owner) note = t('access.ownerCanChange', { name: owner.name });
  else note = t('access.pageOwnerCanChange');

  return (
    <>
      <div className="flex items-center gap-2.5">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
      </div>
      {inheritedFrom && (
        <Link
          href={links.page(spaceKey, inheritedFrom.id)}
          className="mt-2 flex min-h-9 items-center gap-2 rounded-md bg-muted/60 px-2.5 text-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onClick={onClose}
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
            {t.rich('access.fromParent', {
              title: inheritedFrom.title || t('untitled'),
              page: (chunks) => (
                <span className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                  <DocumentsRailIcon icon={inheritedFrom.icon} />
                  <span className="truncate" dir="auto">
                    {chunks}
                  </span>
                </span>
              ),
            })}
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </Link>
      )}
      {people.length > 0 && (
        <ul className="mt-1 max-h-60 overflow-y-auto overscroll-contain">
          {people.map((person) => (
            <li key={person.userId} className="flex min-h-9 items-center gap-2.5 text-sm">
              <Avatar name={person.name} image={person.image} />
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {person.userId === me ? t('access.you') : person.name}
              </span>
              {person.userId === document.ownerUserId ? (
                <span className="text-xs text-muted-foreground">{t('owner')}</span>
              ) : (
                person.kind === 'agent' && (
                  <span className="shrink-0 rounded-full bg-muted px-1.5 text-[11px] font-medium text-muted-foreground">
                    {t('access.agent')}
                  </span>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {note && <p className="mt-2.5 text-[13px] leading-[1.45] text-muted-foreground">{note}</p>}
    </>
  );
}
