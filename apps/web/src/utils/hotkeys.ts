// The app's keyboard shortcuts, in one place. Every binding that runs a command
// is declared here; the listeners (the global layer, the board selection) ask this
// module whether an event matches an id instead of comparing keys themselves, so a
// combination is defined once and can be overridden per instance and per user.
//
// Not listed: Escape to close a surface and the Enter/arrow handling inside inputs,
// menus and dialogs. Those are conventions of the control they belong to, not
// commands, and they are never rebound.

export type HotkeyId =
  | 'palette.toggle'
  | 'sidebar.toggle'
  | 'view.kanban'
  | 'view.table'
  | 'view.timeline'
  | 'view.calendar'
  | 'issue.new'
  | 'issue.next'
  | 'issue.prev'
  | 'initiative.new'
  | 'project.new'
  | 'project.settings'
  | 'chat.toggle'
  | 'chat.stop'
  | 'runs.toggle'
  | 'board.select-all'
  | 'filter.open';

// The heading a shortcut is listed under in the editor. The name of a group, and
// what a shortcut does, are messages under `common.hotkeys`.
export type HotkeyGroup = 'general' | 'workItems';

// `scope` decides when the binding is live. A 'global' one fires even while the
// user types or an overlay is open; an 'app' one is suppressed then, because its
// combination is a plain key that would land in the text being typed.
// `fixed` marks a binding that cannot be rebound: it is owned by a primitive that
// carries its own listener.
export type HotkeyDef = {
  id: HotkeyId;
  group: HotkeyGroup;
  combo: string;
  scope: 'global' | 'app';
  fixed?: true;
};

// The groups in the order the editor lists them.
export const HOTKEY_GROUPS: HotkeyGroup[] = ['general', 'workItems'];

// A combo is written as lowercase tokens joined by '+': the modifiers 'mod'
// (⌘ on macOS, Ctrl elsewhere), 'shift' and 'alt', then the key.
export const HOTKEYS: HotkeyDef[] = [
  {
    id: 'palette.toggle',
    group: 'general',
    combo: 'mod+k',
    scope: 'global',
  },
  // Bound by the sidebar primitive (components/ui/sidebar), which carries its own
  // listener. Listed here so the shortcut is documented in one place; it is not
  // rebindable for that reason.
  {
    id: 'sidebar.toggle',
    group: 'general',
    combo: 'mod+b',
    scope: 'app',
    fixed: true,
  },
  { id: 'issue.new', group: 'general', combo: 'n', scope: 'app' },
  { id: 'initiative.new', group: 'general', combo: 'i', scope: 'app' },
  { id: 'project.new', group: 'general', combo: 'b', scope: 'app' },
  {
    id: 'project.settings',
    group: 'general',
    combo: 's',
    scope: 'app',
  },
  { id: 'chat.toggle', group: 'general', combo: 'c', scope: 'app' },
  // Bound by the chat composer, where it is pressed while typing. Fixed: the editor
  // cannot record Escape, and a plain letter would land in the message being typed.
  {
    id: 'chat.stop',
    group: 'general',
    combo: 'escape',
    scope: 'global',
    fixed: true,
  },
  { id: 'runs.toggle', group: 'general', combo: 'r', scope: 'app' },
  { id: 'view.kanban', group: 'workItems', combo: '1', scope: 'app' },
  { id: 'view.table', group: 'workItems', combo: '2', scope: 'app' },
  { id: 'view.timeline', group: 'workItems', combo: '3', scope: 'app' },
  { id: 'view.calendar', group: 'workItems', combo: '4', scope: 'app' },
  {
    id: 'board.select-all',
    group: 'workItems',
    combo: 'mod+a',
    scope: 'app',
  },
  { id: 'filter.open', group: 'workItems', combo: 'f', scope: 'app' },
  { id: 'issue.next', group: 'workItems', combo: 'j', scope: 'app' },
  { id: 'issue.prev', group: 'workItems', combo: 'k', scope: 'app' },
];

export type HotkeyCombos = Record<HotkeyId, string>;

export const DEFAULT_COMBOS = Object.fromEntries(
  HOTKEYS.map((h) => [h.id, h.combo]),
) as HotkeyCombos;

// Lays a set of overrides over a resolved map. Ids the app does not know are
// ignored, so a stale override left by a removed command cannot shadow a current
// binding. So is a combination its binding cannot take (see bindable).
export function applyOverrides(
  base: HotkeyCombos,
  overrides: Record<string, string>,
): HotkeyCombos {
  const next = { ...base };
  for (const [id, combo] of Object.entries(overrides)) {
    const def = HOTKEYS.find((h) => h.id === id);
    if (def && bindable(def, combo)) next[def.id] = combo;
  }
  return next;
}

type ParsedCombo = { mod: boolean; shift: boolean; alt: boolean; key: string };

function parseCombo(combo: string): ParsedCombo {
  const parts = combo.toLowerCase().split('+');
  return {
    mod: parts.includes('mod'),
    shift: parts.includes('shift'),
    alt: parts.includes('alt'),
    key: parts[parts.length - 1] ?? '',
  };
}

// ⌘ and Ctrl are treated as the same modifier, so a combination works on macOS and
// on Windows/Linux without a per-platform table.
type KeyEventLike = {
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

function matchesParsed(e: KeyEventLike, c: ParsedCombo): boolean {
  const mod = e.metaKey || e.ctrlKey;
  return mod === c.mod && e.shiftKey === c.shift && e.altKey === c.alt;
}

// The key of a press, as a combo writes it. A Latin letter or a digit the layout types is taken
// as is, so AZERTY and Dvorak keep their own letters. Any other character on a letter or digit key
// gives way to the key's place: `л` is K, and the French `&` is 1. A plain sign on a letter key
// stays a sign, as the Dvorak comma on W does.
export function pressedKey(e: Pick<KeyEventLike, 'key' | 'code'>): string {
  const key = e.key.toLowerCase();
  if (/^[a-z0-9]$/.test(key)) return key;
  const [, letter, digit] = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(e.code) ?? [];
  if (digit) return digit;
  if (letter && !/^[!-~]$/.test(key)) return letter.toLowerCase();
  return key;
}

// A global binding fires while the user types, so a combination that types a character would
// take it out of every text field: a plain key, Shift, Option on macOS, or Ctrl+Alt (AltGr) on
// Windows. It needs ⌘/Ctrl without Alt.
export function bindable(def: Pick<HotkeyDef, 'scope'>, combo: string): boolean {
  const c = parseCombo(combo);
  return def.scope !== 'global' || (c.mod && !c.alt);
}

export function matchesCombo(e: KeyEventLike, combo: string): boolean {
  const c = parseCombo(combo);
  return matchesParsed(e, c) && pressedKey(e) === c.key;
}

// The combination a key press stands for, or null when the press cannot be bound:
// a modifier on its own, or a key that is not a letter or a digit. Used by the
// settings screens to record a new binding.
export function comboFromEvent(e: KeyEventLike): string | null {
  const key = pressedKey(e);
  if (!/^[a-z0-9]$/.test(key)) return null;
  const parts: string[] = [];
  if (e.metaKey || e.ctrlKey) parts.push('mod');
  if (e.shiftKey) parts.push('shift');
  if (e.altKey) parts.push('alt');
  parts.push(key);
  return parts.join('+');
}

// True when the event target is a text field, where a plain-key shortcut would
// swallow the character being typed.
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return (
    !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName ?? ''))
  );
}

// The combination as shown in the UI: ⌘K on macOS, Ctrl+K elsewhere. It is wrapped in a
// left-to-right isolate, because Arabic or Persian text around it would turn ⌘K into K⌘.
export function formatCombo(combo: string, isMac: boolean): string {
  const c = parseCombo(combo);
  const out: string[] = [];
  if (c.mod) out.push(isMac ? '⌘' : 'Ctrl');
  if (c.shift) out.push(isMac ? '⇧' : 'Shift');
  if (c.alt) out.push(isMac ? '⌥' : 'Alt');
  out.push(c.key === 'escape' ? 'Esc' : c.key.toUpperCase());
  return `\u2066${out.join(isMac ? '' : '+')}\u2069`;
}
