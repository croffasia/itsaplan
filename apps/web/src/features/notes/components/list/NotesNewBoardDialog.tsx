import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { Project } from '@/lib/api/endpoints/projects';
import ProjectTitlePick from '@/components/common/fields/ProjectTitlePick';
import { useCreateNoteBoard } from '../../services/noteBoards.service';
import { noteBoardPath } from '../../utils/noteBoardPath';
import NoteBoardNameDialog from '../NoteBoardNameDialog';

// A new board in one of the projects where the user may create boards; under Home the project is
// picked in the dialog's title. It stays open until the board exists, then opens it.
export default function NotesNewBoardDialog({
  home,
  projects,
  initial,
  onClose,
}: {
  home: boolean;
  projects: Project[];
  initial: Project;
  onClose: () => void;
}) {
  const t = useTranslations('notes');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const [picked, setPicked] = useState(initial);
  const create = useCreateNoteBoard(picked.ref);

  return (
    <NoteBoardNameDialog
      title={t('newBoard')}
      description={t('newBoardDescription')}
      initial=""
      createIn={picked.name}
      scope={
        home ? (
          <ProjectTitlePick
            value={picked}
            projects={projects}
            label={t('columns.project')}
            onChange={setPicked}
          />
        ) : (
          picked.key
        )
      }
      pending={create.isPending}
      onClose={onClose}
      onSubmit={(name, visibility) =>
        create.mutate(
          { name, visibility },
          { onSuccess: (board) => router.push(noteBoardPath(ws, home, picked.ref, board.id)) },
        )
      }
    />
  );
}
