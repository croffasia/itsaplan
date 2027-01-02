import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ISSUE_TITLE_MAX } from '@/utils/issueTitle';
import type { NewIssueDefaults } from '@/utils/project';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { useQuickAddProject } from '../../hooks/useQuickAddProject';
import { QuickAddProjectPick } from './QuickAddProjectPick';
import type { QuickAddDraft } from '../../utils/quickAddProject';

// A title input. Enter creates the issue and keeps the input open for the next
// one; Escape or leaving the input closes it. On a board with several projects the issue
// could go to, the project follows the title: `defaults` are what the group around the
// input puts on a new issue, which decides those projects.
export function QuickAddInput({
  onAdd,
  onClose,
  className,
  defaults,
}: {
  onAdd: (draft: QuickAddDraft) => Promise<void>;
  onClose: () => void;
  className?: string;
  defaults?: NewIssueDefaults;
}) {
  const t = useTranslations('workItems');
  const tIssue = useTranslations('issue');
  const [draft, setDraft] = useState<QuickAddDraft>({ title: '' });
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const { targets, picked, pick } = useQuickAddProject(defaults, draft.projectId);
  const [picking, setPicking] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const pickable = picked != null && targets.length > 1;

  async function submit() {
    const value = draft.title.trim();
    if (!value || saving) return;
    const submitted = revision.current;
    setSaving(true);
    try {
      // If the project left the board, quickCreate opens the dialog with this title.
      await onAdd({ ...draft, title: value });
      if (revision.current === submitted) setDraft({ title: '' });
    } catch {
      // The MutationCache toasts the failure. The title stays for another try.
    } finally {
      setSaving(false);
    }
  }

  const field = (
    <Input
      ref={input}
      autoFocus
      dir="auto"
      value={draft.title}
      placeholder={tIssue('titlePlaceholder')}
      maxLength={ISSUE_TITLE_MAX}
      aria-label={t('addWorkItem')}
      aria-busy={saving}
      className={cn(pickable && 'min-w-0 flex-1', className)}
      onChange={(e) => {
        revision.current++;
        const title = e.target.value;
        const projectId = draft.projectId ?? picked?.project.id;
        setDraft(title && projectId != null ? { title, projectId } : { title });
      }}
      onBlur={pickable ? undefined : onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) void submit();
      }}
    />
  );
  if (!pickable) return field;

  return (
    <div
      ref={row}
      className="flex w-full min-w-0 items-center gap-1"
      // The focus on the project, or in its open list, keeps the row open.
      onBlur={(e) => {
        if (!picking && !e.currentTarget.contains(e.relatedTarget as Node | null)) onClose();
      }}
    >
      {field}
      <QuickAddProjectPick
        picked={picked}
        targets={targets}
        open={picking}
        onOpenChange={setPicking}
        onPick={(id) => {
          if (id !== picked.project.id) revision.current++;
          if (draft.title) setDraft({ ...draft, projectId: id });
          pick(id);
        }}
        // Typing goes on in the title, unless a click outside the list took the focus.
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const active = document.activeElement;
          if (!active || active === document.body) input.current?.focus();
          else if (!row.current?.contains(active)) onClose();
        }}
      />
    </div>
  );
}
