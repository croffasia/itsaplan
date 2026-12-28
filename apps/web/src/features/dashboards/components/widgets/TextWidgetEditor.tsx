import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';

// The markdown of a text widget, written in place. It grows with what is written, takes the
// focus as it opens, and closes on blur or Escape.
export default function TextWidgetEditor({
  value,
  onChange,
  onDone,
}: {
  value: string;
  onChange: (text: string) => void;
  onDone: () => void;
}) {
  const t = useTranslations('dashboards.text');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    // The frame of a widget just added scrolls to it smoothly; a plain focus would jump there.
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => {
        // Handled here, so the add panel does not close on the same key.
        if (e.key === 'Escape') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      placeholder={t('placeholder')}
      aria-label={t('label')}
      dir="auto"
      className="field-sizing-content min-h-24 w-full resize-none rounded-md bg-accent/40 px-2 py-1.5 font-mono text-xs outline-none placeholder:text-subtle-foreground"
    />
  );
}
