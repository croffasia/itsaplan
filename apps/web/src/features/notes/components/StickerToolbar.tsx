'use client';

import { useTranslations } from 'next-intl';
import { type Editor } from '@tiptap/react';
import { BoldIcon } from '@animateicons/react/lucide/bold-icon';
import { ItalicIcon } from '@animateicons/react/lucide/italic-icon';
import { ListChecksIcon } from '@animateicons/react/lucide/list-checks-icon';
import { SquarePlusIcon } from '@animateicons/react/lucide/square-plus-icon';
import { Trash2Icon } from '@animateicons/react/lucide/trash-2-icon';
import StickerColorPicker from './StickerColorPicker';
import StickerToolbarButton from './StickerToolbarButton';

// The persistent bottom toolbar of a sticky note. Without canEdit only "convert to
// issue" is left.
export default function StickerToolbar({
  editor,
  color,
  onColorChange,
  onConvert,
  onDelete,
  canEdit,
}: {
  editor: Editor | null;
  color: string;
  onColorChange: (key: string) => void;
  onConvert?: () => void;
  onDelete: () => void;
  canEdit: boolean;
}) {
  const t = useTranslations('notes');
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-0.5">
        {canEdit && (
          <>
            <StickerColorPicker value={color} onChange={onColorChange} />
            <StickerToolbarButton
              icon={BoldIcon}
              label={t('bold')}
              active={editor?.isActive('bold')}
              onClick={() => editor?.chain().focus().toggleBold().run()}
            />
            <StickerToolbarButton
              icon={ItalicIcon}
              label={t('italic')}
              active={editor?.isActive('italic')}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            />
            <StickerToolbarButton
              icon={ListChecksIcon}
              label={t('checklist')}
              active={editor?.isActive('taskList')}
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
            />
          </>
        )}
      </div>
      <div className="flex items-center gap-0.5">
        {onConvert && (
          <StickerToolbarButton
            icon={SquarePlusIcon}
            label={t('convertToIssue')}
            onClick={onConvert}
          />
        )}
        {canEdit && (
          <StickerToolbarButton icon={Trash2Icon} label={t('deleteNote')} onClick={onDelete} />
        )}
      </div>
    </div>
  );
}
