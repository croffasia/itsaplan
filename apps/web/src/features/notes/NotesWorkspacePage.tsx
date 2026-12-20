'use client';

import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHomeScope } from '@/hooks/useHomeScope';
import { useNotesList } from './hooks/useNotesList';
import { useNoteBoardProjectOptions } from './services/noteBoards.service';
import NotesList from './components/list/NotesList';

// The note boards of every project of the workspace, under its Home, narrowed by the list's
// teams and projects filter. A new board starts in the one project that filter leaves, if any.
export default function NotesWorkspacePage() {
  const t = useTranslations('notes');
  const tNav = useTranslations('nav');
  useDocumentTitle(tNav('notes'));
  const { data: session } = useSession();
  const scope = useHomeScope(session?.user.id ?? '', 'notes');
  const currentWorkspace = useCurrentWorkspace();
  const list = useNotesList(scope);
  const options = useNoteBoardProjectOptions(
    list.projects.map((project) => project.id),
    list.ready,
  );
  const creatable = list.projects.filter((project) => options.data?.includes(project.id));
  const creatableInScope = creatable.filter((project) => scope.projectIds?.includes(project.id));

  return (
    <NotesList
      home
      description={t('workspaceSubtitle', { workspace: currentWorkspace?.name ?? '' })}
      emptyDescription={t('workspaceEmptyDescription')}
      list={list}
      creatable={creatable}
      initial={creatableInScope.length === 1 ? creatableInScope[0] : creatable[0]}
    />
  );
}
