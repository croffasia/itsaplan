import { useContext, useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import Avatar from '@/components/common/Avatar';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { IssueOpenerCtx, ShellCtx } from '@/context/shellContext';
import type { Assignee } from '@/lib/api/endpoints/projects';
import { openIssuesOf, pressedMention } from './mentionCard';

// The card of the person a mention chip names, opened by a press on the chip: who they
// are and their open issues in the project. A handle the project does not know opens
// nothing.
export default function EditorMentionCard({ editor }: { editor: Editor }) {
  const t = useTranslations('common.editor');
  const project = useContext(ShellCtx)?.project;
  const openIssue = useContext(IssueOpenerCtx);
  const [shown, setShown] = useState<{ person: Assignee; chip: HTMLElement } | null>(null);

  useEffect(() => {
    if (!project) return;
    const root = editor.view.dom;
    const press = (event: MouseEvent) => {
      const chip = pressedMention(event, editor.view);
      if (!chip) return;
      const handle = chip.dataset.mention?.toLowerCase();
      const person = project.assignees.find((a) => a.username?.toLowerCase() === handle);
      if (!person) return;
      // Ahead of the editor, which then neither takes the focus nor places the caret.
      event.preventDefault();
      setShown({ person, chip });
    };
    root.addEventListener('mousedown', press, true);
    return () => root.removeEventListener('mousedown', press, true);
  }, [editor, project]);

  if (!project || !shown) return null;
  const { person, chip } = shown;
  const issues = openIssuesOf(project, person.userId);

  return (
    <Popover open onOpenChange={(open) => !open && setShown(null)}>
      <PopoverAnchor virtualRef={{ current: chip }} />
      <PopoverContent
        side="top"
        align="start"
        aria-label={t('personCard')}
        className="w-75 max-w-[calc(100vw-24px)] p-0"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <div className="flex items-center gap-3 p-3">
          <Avatar name={person.name} image={person.image} className="size-10 text-sm" />
          <div className="min-w-0">
            <div className="truncate font-medium" dir="auto">
              {person.name}
            </div>
            <div className="truncate text-xs text-muted-foreground" dir="ltr">
              @{person.username}
              {person.kind === 'member' && (
                <>
                  {' · '}
                  <a href={`mailto:${person.email}`} className="hover:underline">
                    {person.email}
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="border-t p-1">
          <div className="px-2 py-1 text-xs text-muted-foreground">
            {t('openIssues', { count: issues.length })}
          </div>
          <div className="max-h-60 overflow-y-auto">
            {issues.map((issue) => (
              <button
                key={issue.id}
                type="button"
                className="flex w-full gap-2 rounded-sm px-2 py-1 text-start text-sm hover:bg-accent"
                onClick={() => {
                  setShown(null);
                  openIssue?.(issue.id);
                }}
              >
                <span className="shrink-0 text-muted-foreground" dir="ltr">
                  {issue.identifier}
                </span>
                <span className="truncate" dir="auto">
                  {issue.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
