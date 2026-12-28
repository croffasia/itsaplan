import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { WidgetBodyProps } from '@/utils/dashboardWidgetKinds';
import Markdown from '@/components/common/Markdown';
import { cn } from '@/lib/utils';
import { useWidgetSettings } from '../../context/widgetSettings';
import TextWidgetEditor from './TextWidgetEditor';
import WidgetEmpty from './WidgetEmpty';

// Text the dashboard's editors write in markdown: a note, the goals, links. In edit mode it is
// written in place: a click on it, or Enter, opens the editor, and a text widget just added
// opens with it.
export default function TextWidget({ widget, onConfigChange }: WidgetBodyProps) {
  const t = useTranslations('dashboards.text');
  const fresh = useWidgetSettings()?.fresh === true;
  const [writing, setWriting] = useState(fresh);
  const text = widget.config?.text ?? '';
  const written = text.trim() !== '';

  if (onConfigChange && writing) {
    return (
      <TextWidgetEditor
        value={text}
        onChange={(next) => onConfigChange({ text: next })}
        onDone={() => setWriting(false)}
      />
    );
  }
  const content = written ? (
    <div className="text-sm">
      <Markdown agentBlocks={false}>{text}</Markdown>
    </div>
  ) : (
    <WidgetEmpty>{t(onConfigChange ? 'write' : 'empty')}</WidgetEmpty>
  );
  if (!onConfigChange) return content;
  return (
    <div
      role="button"
      tabIndex={0}
      title={t('edit')}
      onClick={() => setWriting(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          setWriting(true);
        }
      }}
      // A link in the text would open on the click that starts writing.
      className={cn(
        'h-full min-h-24 cursor-text rounded-md outline-none hover:bg-accent/30 focus-visible:bg-accent/30 focus-visible:ring-2 focus-visible:ring-ring/50 [&_a]:pointer-events-none',
        !written && 'flex',
      )}
    >
      {content}
    </div>
  );
}
