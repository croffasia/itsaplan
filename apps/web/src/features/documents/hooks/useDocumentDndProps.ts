import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useTranslations } from 'next-intl';

// Enter keeps opening the page, so only Space picks it up.
const keyboardCodes = { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter', 'Tab'] };

// What a drag context of page trees is set up with: its sensors and what a screen reader hears.
export function useDocumentDndProps(
  title: (id: UniqueIdentifier) => string,
  coordinateGetter: KeyboardCoordinateGetter = sortableKeyboardCoordinates,
) {
  const t = useTranslations('documents');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter, keyboardCodes }),
  );
  const name = (id: UniqueIdentifier) => title(id).trim() || t('untitled');
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('dragStarted', { title: name(active.id) }),
    onDragOver: ({ over }) => (over ? t('dragOver', { title: name(over.id) }) : undefined),
    onDragEnd: ({ over }) => (over ? t('dragEnded', { title: name(over.id) }) : t('dragCanceled')),
    onDragCancel: () => t('dragCanceled'),
  };
  return {
    sensors,
    accessibility: {
      screenReaderInstructions: { draggable: t('dragInstructions') },
      announcements,
    },
  };
}
