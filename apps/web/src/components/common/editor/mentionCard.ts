import type { EditorView } from '@tiptap/pm/view';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { applyFilters } from '@/utils/filters';

// The mention chip under a plain left press, while the text is not being edited. A
// press in text that has the focus places the caret, as on any other character.
export function pressedMention(
  event: MouseEvent,
  view: Pick<EditorView, 'dom' | 'editable' | 'hasFocus'>,
): HTMLElement | null {
  if (view.editable && view.hasFocus()) return null;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return null;
  if (!(event.target instanceof Element)) return null;
  const chip = event.target.closest<HTMLElement>('[data-mention]');
  return chip && view.dom.contains(chip) ? chip : null;
}

export function openIssuesOf(project: ProjectDetail, userId: string): Issue[] {
  return applyFilters(
    project.issues,
    {
      conditions: [
        { id: 'assignee', field: 'assignee', op: 'is', values: [userId] },
        { id: 'open', field: 'statusType', op: 'is_not', values: ['completed', 'canceled'] },
      ],
    },
    project,
  );
}
