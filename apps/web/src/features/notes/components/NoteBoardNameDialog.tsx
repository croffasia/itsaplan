'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { NewBoardVisibility } from '../utils/visibility';
import NotesAccessChoice from './NotesAccessChoice';

// The name of a note board, asked when it is renamed or created. Creating (`createIn`, the
// project's name) also asks who sees the board.
export default function NoteBoardNameDialog({
  title,
  description,
  initial,
  createIn,
  project,
  pending = false,
  onClose,
  onSubmit,
}: {
  title: string;
  description?: string;
  initial: string;
  createIn?: string;
  // The field of the project the board is created in, when the list spans several projects.
  project?: ReactNode;
  // Set while the board is saved, so a second submit does not save it again.
  pending?: boolean;
  onClose: () => void;
  onSubmit: (name: string, visibility: NewBoardVisibility) => void;
}) {
  const t = useTranslations('notes');
  const tCommon = useTranslations('common');
  const [name, setName] = useState(initial);
  const [visibility, setVisibility] = useState<NewBoardVisibility>('public');
  const isValid = name.trim().length > 0;

  return (
    <Modal title={title} description={description} onClose={onClose}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (isValid) onSubmit(name.trim(), visibility);
        }}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="board-name">{t('boardName')}</Label>
            <Input
              id="board-name"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {project && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="board-project">{t('columns.project')}</Label>
              {project}
            </div>
          )}
          {createIn !== undefined && (
            <NotesAccessChoice value={visibility} projectName={createIn} onChange={setVisibility} />
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={!isValid || pending}>
            {createIn !== undefined ? t('createBoard') : tCommon('save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
