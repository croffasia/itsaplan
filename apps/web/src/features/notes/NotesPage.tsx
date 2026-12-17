'use client';

import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { usePermissions } from '@/hooks/usePermissions';
import { useNotesList } from './hooks/useNotesList';
import NotesList from './components/list/NotesList';

// The note boards of one project, inside it.
export default function NotesPage() {
  const t = useTranslations('notes');
  const tNav = useTranslations('nav');
  const { project } = useShell();
  const { can } = usePermissions();
  const name = project?.project.name;
  useDocumentTitle(titlePath(name, tNav('notes')));
  const list = useNotesList();
  const [own] = list.projects;
  const creatable = own && !own.archivedAt && can('note_boards', 'create') ? [own] : [];

  if (project && !can('note_boards', 'read')) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-sm text-muted-foreground">
        {t('noAccess')}
      </div>
    );
  }

  return (
    <NotesList
      home={false}
      description={t('projectSubtitle', { project: name ?? '' })}
      emptyDescription={t('emptyDescription')}
      list={list}
      creatable={creatable}
      initial={creatable[0]}
    />
  );
}
