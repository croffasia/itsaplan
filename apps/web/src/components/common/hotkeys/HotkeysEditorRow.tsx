import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { bindable, comboFromEvent, formatCombo, type HotkeyDef } from '@/utils/hotkeys';
import { useIsMac } from '@/context/useHotkeys';
import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';

// One shortcut in the editor: what it does, the combination in effect, and the
// controls to rebind or reset it. Pressing "Change" listens for the next key press
// and reports the combination it stands for; Escape cancels. A global shortcut waits for
// a press it can take (see bindable). A fixed shortcut (one owned by a UI primitive) is
// shown but cannot be rebound.
export default function HotkeysEditorRow({
  def,
  combo,
  overridden,
  conflictWith,
  onRecord,
  onReset,
}: {
  def: HotkeyDef;
  combo: string;
  // True when this row's binding comes from the layer being edited, not below it.
  overridden: boolean;
  // What the command already using this combination does, if any.
  conflictWith: string | null;
  onRecord: (combo: string) => void;
  onReset: () => void;
}) {
  const tCommon = useTranslations('common');
  const t = useTranslations('common.hotkeys');
  const isMac = useIsMac();
  const [recording, setRecording] = useState(false);
  const command = t(`commands.${def.id}`);

  useEffect(() => {
    if (!recording) return;
    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecording(false);
        return;
      }
      const next = comboFromEvent(e);
      if (!next || !bindable(def, next)) return;
      setRecording(false);
      onRecord(next);
    }
    // Capture, so the app's own key layer does not act on the press being recorded.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording, onRecord, def]);

  return (
    <div className="flex items-center gap-4 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{command}</p>
        {conflictWith && (
          <p className="mt-0.5 text-xs text-destructive">
            {t('conflict', { command: conflictWith })}
          </p>
        )}
        {recording && def.scope === 'global' && (
          <p className="mt-0.5 text-xs text-muted-foreground">{t('needsModifier')}</p>
        )}
      </div>
      <kbd
        className={`w-24 shrink-0 rounded px-1.5 py-1 text-center font-mono text-[11px] ${
          recording ? 'bg-accent text-accent-foreground' : 'bg-muted text-foreground'
        }`}
      >
        {recording ? t('pressKeys') : formatCombo(combo, isMac)}
      </kbd>
      {def.fixed ? (
        <span className="w-28 shrink-0 text-end text-xs text-muted-foreground">{t('fixed')}</span>
      ) : (
        <div className="flex w-28 shrink-0 justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label={recording ? undefined : t('changeShortcut', { command })}
            onClick={() => setRecording((r) => !r)}
          >
            {recording ? tCommon('cancel') : tCommon('change')}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t('resetShortcut', { command })}
            disabled={!overridden}
            onClick={onReset}
          >
            <RotateCcw className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
