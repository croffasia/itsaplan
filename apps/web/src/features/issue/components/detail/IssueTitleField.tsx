import { useTranslations } from 'next-intl';
import { ISSUE_TITLE_MAX } from '@/utils/issueTitle';

// A textarea, not an input, so a long title wraps and is shown in full. Its value stays
// single-line: Enter commits instead of inserting a newline, and pasted line breaks are
// collapsed on blur.
export default function IssueTitleField({
  title,
  onSave,
}: {
  title: string;
  onSave: (next: string) => void;
}) {
  const t = useTranslations('issue');
  return (
    <textarea
      // Laid out by the script the title is written in, not the interface
      // language, so an Arabic title reads correctly in an English session.
      dir="auto"
      className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent text-lg leading-snug font-semibold outline-none placeholder:text-muted-foreground"
      rows={1}
      placeholder={t('titlePlaceholder')}
      maxLength={ISSUE_TITLE_MAX}
      defaultValue={title}
      key={`title-${title}`}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
        // The Escape that leaves the field also blurs it, which saves what it holds.
        if (e.key === 'Escape') e.currentTarget.value = title;
      }}
      onBlur={(e) => {
        const next = e.target.value.replace(/\s+/g, ' ').trim();
        // An issue always has a title, so an emptied field shows the saved one again.
        e.target.value = next || title;
        if (next && next !== title) onSave(next);
      }}
    />
  );
}
